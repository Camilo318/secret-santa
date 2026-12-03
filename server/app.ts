import { zValidator } from "@hono/zod-validator"
import { and, eq, or } from "drizzle-orm"
import { Hono, type Context } from "hono"
import { createMiddleware } from "hono/factory"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { z } from "zod"
import {
  WISHLIST_MAX_LENGTH,
  type ApiErrorCode,
  type CreateEventResponse,
  type JoinPageView,
  type JoinResponse,
  type LostLinkResponse,
} from "../shared/api"
import {
  checkFeasibility,
  draw,
  spliceJoin,
  spliceWithdraw,
} from "../shared/draw"
import {
  cleanName,
  emailKey,
  MAX_PARTICIPANTS,
  nameKey,
} from "../shared/participants"
import type { Config } from "./config"
import type { Db } from "./db"
import { assignments, events, participants } from "./db/schema"
import { deliver } from "./mail/deliveries"
import type { Mailer } from "./mail/mailer"
import {
  adminLinkEmail,
  assignmentChangedEmail,
  invitationEmail,
  linkResendEmail,
  resetNoticeEmail,
  resultNoticeEmail,
} from "./mail/templates"
import { applyResendEvent, verifyResendWebhook } from "./mail/webhook"
import { createRateLimiter } from "./rate-limit"
import {
  hashToken,
  joinLinkToken,
  newToken,
  participantLinkToken,
  tokensMatch,
} from "./tokens"
import {
  assignmentsOf,
  exclusionsOf,
  findDuplicate,
  findParticipant,
  findParticipantByEmail,
  loadAdminView,
  loadParticipantView,
  participantIdsOf,
  participantsOf,
  replaceExclusions,
  toPublicEventView,
  type EventRow,
  type ParticipantRow,
  type Tx,
} from "./views"

export type Deps = {
  db: Db
  mailer: Mailer
  config: Config
  /** Registrations through one Event's Join Link allowed per window. */
  joinLimit?: { limit: number; windowMs: number }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null)

const eventDetails = z.object({
  name: z.string().trim().min(1).max(100),
  date: z
    .union([z.iso.date(), z.literal("")])
    .nullish()
    .transform((v) => v || null),
  budget: optionalText(50),
  notes: optionalText(1000),
})

const email = z.string().trim().toLowerCase().max(200).pipe(z.email())

const createEventBody = eventDetails.extend({ organizerEmail: email })

const participantName = z.string().trim().min(1).max(60).transform(cleanName)

const participantIds = z.array(z.string()).max(500)

const addParticipantBody = z.object({
  name: participantName,
  email,
  excludedIds: participantIds.default([]),
})

const updateParticipantBody = z
  .object({ name: participantName.optional(), email: email.optional() })
  .refine((v) => v.name !== undefined || v.email !== undefined)

const joinBody = z.object({ name: participantName, email })

const lostLinkBody = z.object({ email })

const exclusionsBody = z.object({ excludedIds: participantIds })

const wishlistBody = z.object({
  wishlist: z.string().trim().max(WISHLIST_MAX_LENGTH),
})

function fail(c: Context, status: ContentfulStatusCode, error: ApiErrorCode) {
  return c.json({ error }, status)
}

const bearerToken = (c: Context) =>
  c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1]

type AdminEnv = { Variables: { event: EventRow } }
type ParticipantEnv = {
  Variables: { event: EventRow; participant: ParticipantRow }
}

export function createApp({
  db,
  mailer,
  config,
  joinLimit = { limit: 30, windowMs: 10 * 60 * 1000 },
}: Deps) {
  const linkFor = (participantId: string, version: number) =>
    participantLinkToken(config.linkSecret, participantId, version)
  const participantUrl = (participant: ParticipantRow) =>
    `${config.appUrl}/p#${linkFor(participant.id, participant.linkVersion).token}`
  const joinTokenOf = (event: EventRow) =>
    joinLinkToken(config.linkSecret, event.id, event.joinVersion)
  const adminView = (eventId: string) => loadAdminView(db, eventId, joinTokenOf)
  const allowJoin = createRateLimiter(joinLimit)
  const allowResendTo = createRateLimiter({
    limit: 3,
    windowMs: 60 * 60 * 1000,
  })
  const allowOrganizerResend = createRateLimiter({
    limit: 5,
    windowMs: 60 * 60 * 1000,
  })

  type NewParticipant = {
    name: string
    email: string
    excludedIds: string[]
    selfRegistered: boolean
  }

  const insertParticipantRow = (
    tx: Tx,
    eventId: string,
    id: string,
    input: NewParticipant
  ) => {
    const [row] = tx
      .insert(participants)
      .values({
        id,
        eventId,
        name: input.name,
        nameKey: nameKey(input.name),
        email: input.email,
        emailKey: emailKey(input.email),
        linkTokenHash: linkFor(id, 0).hash,
        selfRegistered: input.selfRegistered,
      })
      .returning()
      .all()
    replaceExclusions(tx, eventId, id, input.excludedIds)
    return row
  }

  const insertParticipant = (event: EventRow, input: NewParticipant) =>
    db.transaction((tx) =>
      insertParticipantRow(tx, event.id, crypto.randomUUID(), input)
    )

  const requireAdmin = createMiddleware<AdminEnv>(async (c, next) => {
    const token = bearerToken(c)
    const eventId = c.req.param("eventId")
    const event =
      token && eventId
        ? db
            .select()
            .from(events)
            .where(
              and(
                eq(events.id, eventId),
                eq(events.adminTokenHash, hashToken(token))
              )
            )
            .get()
        : undefined
    if (!event) return fail(c, 401, "unauthorized")
    c.set("event", event)
    await next()
  })

  const requireDraft = createMiddleware<AdminEnv>(async (c, next) => {
    if (c.get("event").status === "drawn") return fail(c, 409, "event_drawn")
    await next()
  })

  const requireParticipant = createMiddleware<ParticipantEnv>(
    async (c, next) => {
      const token = bearerToken(c)
      const participant = token
        ? db
            .select()
            .from(participants)
            .where(eq(participants.linkTokenHash, hashToken(token)))
            .get()
        : undefined
      if (!participant) return fail(c, 401, "unauthorized")
      c.set("participant", participant)
      c.set(
        "event",
        db
          .select()
          .from(events)
          .where(eq(events.id, participant.eventId))
          .get()!
      )
      await next()
    }
  )

  const sendInvitation = (event: EventRow, participant: ParticipantRow) =>
    deliver(
      db,
      mailer,
      { eventId: event.id, participantId: participant.id, kind: "invitation" },
      invitationEmail(
        participant.email,
        participant.name,
        event,
        participantUrl(participant)
      )
    )

  const sendResultNotice = (event: EventRow, participant: ParticipantRow) =>
    deliver(
      db,
      mailer,
      {
        eventId: event.id,
        participantId: participant.id,
        kind: "result_notice",
      },
      resultNoticeEmail(
        participant.email,
        participant.name,
        event,
        participantUrl(participant)
      )
    )

  const sendAssignmentChanged = (
    event: EventRow,
    participant: ParticipantRow
  ) =>
    deliver(
      db,
      mailer,
      {
        eventId: event.id,
        participantId: participant.id,
        kind: "assignment_changed",
      },
      assignmentChangedEmail(
        participant.email,
        participant.name,
        event.name,
        participantUrl(participant)
      )
    )

  const sendResetNotice = (event: EventRow, participant: ParticipantRow) =>
    deliver(
      db,
      mailer,
      {
        eventId: event.id,
        participantId: participant.id,
        kind: "reset_notice",
      },
      resetNoticeEmail(
        participant.email,
        participant.name,
        event.name,
        participantUrl(participant)
      )
    )

  const sendLinkResend = (event: EventRow, participant: ParticipantRow) =>
    deliver(
      db,
      mailer,
      { eventId: event.id, participantId: participant.id, kind: "link_resend" },
      linkResendEmail(
        participant.email,
        participant.name,
        event.name,
        participantUrl(participant)
      )
    )

  /** The Giver a Splice moved has a new Assignment they have not seen yet. */
  const markUnviewed = (tx: Tx, participantId: string) =>
    tx
      .update(participants)
      .set({ viewedAt: null })
      .where(eq(participants.id, participantId))
      .run()

  const admin = new Hono<AdminEnv>()
    .use(requireAdmin)
    .get("/", (c) => c.json(adminView(c.get("event").id)))
    .patch("/", zValidator("json", eventDetails), (c) => {
      const eventId = c.get("event").id
      db.update(events)
        .set(c.req.valid("json"))
        .where(eq(events.id, eventId))
        .run()
      return c.json(adminView(eventId))
    })
    .delete("/", (c) => {
      db.delete(events)
        .where(eq(events.id, c.get("event").id))
        .run()
      return c.body(null, 204)
    })
    .post(
      "/participants",
      zValidator("json", addParticipantBody),
      async (c) => {
        const event = c.get("event")
        const body = c.req.valid("json")

        const duplicate = findDuplicate(db, event.id, body)
        if (duplicate) return fail(c, 409, duplicate)
        const known = participantIdsOf(db, event.id)
        if (!body.excludedIds.every((id) => known.has(id))) {
          return fail(c, 400, "unknown_participant")
        }
        if (known.size >= MAX_PARTICIPANTS) return fail(c, 409, "event_full")
        const input = { ...body, selfRegistered: false }

        if (event.status === "draft") {
          const participant = insertParticipant(event, input)
          await sendInvitation(event, participant)
          return c.json(adminView(event.id), 201)
        }

        // Late Join (ADR 0001): A→B becomes A→newcomer→B.
        const id = crypto.randomUUID()
        const pairs = [
          ...exclusionsOf(db, event.id),
          ...body.excludedIds.map((other): [string, string] => [id, other]),
        ]
        const viewed = new Set(
          participantsOf(db, event.id)
            .filter((p) => p.viewedAt)
            .map((p) => p.id)
        )
        const splice = spliceJoin(
          assignmentsOf(db, event.id),
          id,
          pairs,
          viewed
        )
        if (!splice.ok) return fail(c, 409, "reset_required")

        const movedGiverId = splice.removed.giverId
        const newcomer = db.transaction((tx) => {
          const row = insertParticipantRow(tx, event.id, id, input)
          tx.delete(assignments)
            .where(
              and(
                eq(assignments.eventId, event.id),
                eq(assignments.giverId, movedGiverId)
              )
            )
            .run()
          tx.insert(assignments)
            .values(splice.added.map((a) => ({ eventId: event.id, ...a })))
            .run()
          markUnviewed(tx, movedGiverId)
          return row
        })

        await Promise.all([
          sendResultNotice(event, newcomer),
          sendAssignmentChanged(
            event,
            findParticipant(db, event.id, movedGiverId)!
          ),
        ])
        return c.json(adminView(event.id), 201)
      }
    )
    .patch(
      "/participants/:participantId",
      zValidator("json", updateParticipantBody),
      async (c) => {
        const event = c.get("event")
        const participant = findParticipant(
          db,
          event.id,
          c.req.param("participantId")
        )
        if (!participant) return fail(c, 404, "unknown_participant")
        const body = c.req.valid("json")

        const emailChanged =
          body.email !== undefined &&
          emailKey(body.email) !== participant.emailKey

        const duplicate = findDuplicate(db, event.id, body, participant.id)
        if (duplicate) return fail(c, 409, duplicate)

        const linkVersion = participant.linkVersion + 1
        const [updated] = db
          .update(participants)
          .set({
            ...(body.name !== undefined && {
              name: body.name,
              nameKey: nameKey(body.name),
            }),
            ...(body.email !== undefined && {
              email: body.email,
              emailKey: emailKey(body.email),
            }),
            ...(emailChanged && {
              linkVersion,
              linkTokenHash: linkFor(participant.id, linkVersion).hash,
            }),
          })
          .where(eq(participants.id, participant.id))
          .returning()
          .all()

        if (emailChanged) {
          await (event.status === "drawn"
            ? sendResultNotice(event, updated)
            : sendInvitation(event, updated))
        }
        return c.json(adminView(event.id))
      }
    )
    .delete("/participants/:participantId", async (c) => {
      const event = c.get("event")
      const participant = findParticipant(
        db,
        event.id,
        c.req.param("participantId")
      )
      if (!participant) return fail(c, 404, "unknown_participant")

      if (event.status === "draft") {
        db.delete(participants).where(eq(participants.id, participant.id)).run()
        return c.json(adminView(event.id))
      }

      // Withdrawal (ADR 0001): A→leaving→B becomes A→B.
      const splice = spliceWithdraw(
        assignmentsOf(db, event.id),
        participant.id,
        exclusionsOf(db, event.id)
      )
      if (!splice.ok) return fail(c, 409, "reset_required")

      const movedGiverId = splice.added.giverId
      db.transaction((tx) => {
        tx.delete(assignments)
          .where(
            and(
              eq(assignments.eventId, event.id),
              or(
                eq(assignments.giverId, participant.id),
                eq(assignments.recipientId, participant.id)
              )
            )
          )
          .run()
        tx.insert(assignments)
          .values({ eventId: event.id, ...splice.added })
          .run()
        markUnviewed(tx, movedGiverId)
        tx.delete(participants).where(eq(participants.id, participant.id)).run()
      })

      await sendAssignmentChanged(
        event,
        findParticipant(db, event.id, movedGiverId)!
      )
      return c.json(adminView(event.id))
    })
    .post("/participants/:participantId/resend", async (c) => {
      const event = c.get("event")
      const participant = findParticipant(
        db,
        event.id,
        c.req.param("participantId")
      )
      if (!participant) return fail(c, 404, "unknown_participant")
      if (!allowOrganizerResend(participant.id))
        return fail(c, 429, "rate_limited")
      await (event.status === "drawn"
        ? sendResultNotice(event, participant)
        : sendInvitation(event, participant))
      return c.json(adminView(event.id))
    })
    .put(
      "/participants/:participantId/exclusions",
      requireDraft,
      zValidator("json", exclusionsBody),
      (c) => {
        const event = c.get("event")
        const participant = findParticipant(
          db,
          event.id,
          c.req.param("participantId")
        )
        if (!participant) return fail(c, 404, "unknown_participant")
        const { excludedIds } = c.req.valid("json")
        const known = participantIdsOf(db, event.id)
        if (
          !excludedIds.every((id) => known.has(id) && id !== participant.id)
        ) {
          return fail(c, 400, "unknown_participant")
        }
        db.transaction((tx) =>
          replaceExclusions(tx, event.id, participant.id, excludedIds)
        )
        return c.json(adminView(event.id))
      }
    )
    .post("/draw", requireDraft, async (c) => {
      const eventId = c.get("event").id
      const people = participantsOf(db, eventId)
      const ids = people.map((p) => p.id)
      const pairs = exclusionsOf(db, eventId)
      const result = checkFeasibility(ids, pairs).feasible
        ? draw(ids, pairs)
        : null
      if (!result) return fail(c, 409, "not_feasible")

      const drawn = db.transaction((tx) => {
        const [row] = tx
          .update(events)
          .set({ status: "drawn", drawnAt: new Date() })
          .where(and(eq(events.id, eventId), eq(events.status, "draft")))
          .returning()
          .all()
        if (row)
          tx.insert(assignments)
            .values(result.map((a) => ({ eventId, ...a })))
            .run()
        return row
      })
      if (!drawn) return fail(c, 409, "event_drawn")

      await Promise.all(people.map((p) => sendResultNotice(drawn, p)))
      return c.json(adminView(eventId))
    })
    .post("/reset", async (c) => {
      const event = c.get("event")
      const viewers = participantsOf(db, event.id).filter((p) => p.viewedAt)

      const reset = db.transaction((tx) => {
        const [row] = tx
          .update(events)
          .set({ status: "draft", drawnAt: null })
          .where(and(eq(events.id, event.id), eq(events.status, "drawn")))
          .returning()
          .all()
        if (!row) return null
        tx.delete(assignments).where(eq(assignments.eventId, event.id)).run()
        tx.update(participants)
          .set({ viewedAt: null })
          .where(eq(participants.eventId, event.id))
          .run()
        return row
      })
      if (!reset) return fail(c, 409, "event_not_drawn")

      await Promise.all(viewers.map((p) => sendResetNotice(reset, p)))
      return c.json(adminView(event.id))
    })
    .post("/join-link/rotate", requireDraft, (c) => {
      const event = c.get("event")
      db.update(events)
        .set({ joinVersion: event.joinVersion + 1 })
        .where(eq(events.id, event.id))
        .run()
      return c.json(adminView(event.id))
    })

  const requireJoinLink = createMiddleware<AdminEnv>(async (c, next) => {
    const token = bearerToken(c)
    const eventId = c.req.param("eventId")
    const event = eventId
      ? db.select().from(events).where(eq(events.id, eventId)).get()
      : undefined
    if (!token || !event || !tokensMatch(token, joinTokenOf(event))) {
      return fail(c, 401, "unauthorized")
    }
    c.set("event", event)
    await next()
  })

  const join = new Hono<AdminEnv>()
    .use(requireJoinLink)
    .get("/", (c) =>
      c.json({
        event: toPublicEventView(c.get("event")),
      } satisfies JoinPageView)
    )
    .post("/", zValidator("json", joinBody), async (c) => {
      const event = c.get("event")
      if (event.status === "drawn") return fail(c, 409, "event_drawn")
      if (!allowJoin(event.id)) return fail(c, 429, "rate_limited")
      const body = c.req.valid("json")

      const existing = findParticipantByEmail(db, event.id, body.email)
      if (existing) {
        if (!allowResendTo(existing.id)) return fail(c, 429, "rate_limited")
        const delivery = await sendLinkResend(event, existing)
        return c.json({
          result: "already_registered",
          delivery,
        } satisfies JoinResponse)
      }
      if (findDuplicate(db, event.id, { name: body.name }))
        return fail(c, 409, "duplicate_name")
      if (participantIdsOf(db, event.id).size >= MAX_PARTICIPANTS) {
        return fail(c, 409, "event_full")
      }

      const participant = insertParticipant(event, {
        ...body,
        excludedIds: [],
        selfRegistered: true,
      })
      const delivery = await sendInvitation(event, participant)
      return c.json(
        { result: "registered", delivery } satisfies JoinResponse,
        201
      )
    })
    // Lost link: works before and after the Draw, for anyone holding the Join Link.
    .post("/resend", zValidator("json", lostLinkBody), async (c) => {
      const event = c.get("event")
      if (!allowJoin(event.id)) return fail(c, 429, "rate_limited")
      const participant = findParticipantByEmail(
        db,
        event.id,
        c.req.valid("json").email
      )
      if (!participant)
        return c.json({ found: false } satisfies LostLinkResponse)
      if (!allowResendTo(participant.id)) return fail(c, 429, "rate_limited")
      await sendLinkResend(event, participant)
      return c.json({ found: true } satisfies LostLinkResponse)
    })

  const me = new Hono<ParticipantEnv>()
    .use(requireParticipant)
    .get("/", (c) => {
      const event = c.get("event")
      let participant = c.get("participant")
      if (event.status === "drawn" && !participant.viewedAt) {
        ;[participant] = db
          .update(participants)
          .set({ viewedAt: new Date() })
          .where(eq(participants.id, participant.id))
          .returning()
          .all()
      }
      return c.json(loadParticipantView(db, event, participant))
    })
    .put("/wishlist", zValidator("json", wishlistBody), (c) => {
      const [participant] = db
        .update(participants)
        .set({
          wishlist: c.req.valid("json").wishlist,
          wishlistUpdatedAt: new Date(),
        })
        .where(eq(participants.id, c.get("participant").id))
        .returning()
        .all()
      return c.json(loadParticipantView(db, c.get("event"), participant))
    })

  return new Hono()
    .basePath("/api")
    .get("/health", (c) => c.json({ ok: true }))
    .post("/events", zValidator("json", createEventBody), async (c) => {
      const body = c.req.valid("json")
      const { token, hash } = newToken()
      const [event] = db
        .insert(events)
        .values({ ...body, adminTokenHash: hash })
        .returning()
        .all()

      const adminUrl = `${config.appUrl}/admin/${event.id}#${token}`
      const adminLinkDelivery = await deliver(
        db,
        mailer,
        { eventId: event.id, participantId: null, kind: "admin_link" },
        adminLinkEmail(event.organizerEmail, event.name, adminUrl)
      )
      const response: CreateEventResponse = {
        eventId: event.id,
        adminToken: token,
        adminLinkDelivery,
      }
      return c.json(response, 201)
    })
    .route("/admin/events/:eventId", admin)
    .post("/webhooks/resend", async (c) => {
      if (!config.resendWebhookSecret) return c.notFound()
      const body = await c.req.text()
      const headers = {
        id: c.req.header("svix-id"),
        timestamp: c.req.header("svix-timestamp"),
        signature: c.req.header("svix-signature"),
      }
      if (!verifyResendWebhook(config.resendWebhookSecret, headers, body)) {
        return fail(c, 400, "unauthorized")
      }
      try {
        applyResendEvent(db, JSON.parse(body))
      } catch {
        return c.json({ error: "invalid_payload" }, 400)
      }
      return c.json({ ok: true })
    })
    .route("/me", me)
    .route("/join/:eventId", join)
}

export type AppType = ReturnType<typeof createApp>
