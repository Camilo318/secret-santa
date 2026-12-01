import { zValidator } from "@hono/zod-validator"
import { and, eq } from "drizzle-orm"
import { Hono, type Context } from "hono"
import { createMiddleware } from "hono/factory"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { z } from "zod"
import type { ApiErrorCode, CreateEventResponse } from "../shared/api"
import { cleanName, emailKey, nameKey } from "../shared/participants"
import type { Config } from "./config"
import type { Db } from "./db"
import { events, participants } from "./db/schema"
import { deliver } from "./mail/deliveries"
import type { Mailer } from "./mail/mailer"
import { adminLinkEmail, invitationEmail } from "./mail/templates"
import { hashToken, newToken } from "./tokens"
import {
  findDuplicate,
  findParticipant,
  loadAdminView,
  participantIdsOf,
  replaceExclusions,
  type EventRow,
  type ParticipantRow,
} from "./views"

export type Deps = { db: Db; mailer: Mailer; config: Config }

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

const email = z.email().trim().toLowerCase().max(200)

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

const exclusionsBody = z.object({ excludedIds: participantIds })

function fail(c: Context, status: ContentfulStatusCode, error: ApiErrorCode) {
  return c.json({ error }, status)
}

type AdminEnv = { Variables: { event: EventRow } }

export function createApp({ db, mailer, config }: Deps) {
  const requireAdmin = createMiddleware<AdminEnv>(async (c, next) => {
    const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1]
    const eventId = c.req.param("eventId")
    const event =
      token && eventId
        ? db
            .select()
            .from(events)
            .where(and(eq(events.id, eventId), eq(events.adminTokenHash, hashToken(token))))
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

  const sendInvitation = (event: EventRow, participant: ParticipantRow, token: string) =>
    deliver(
      db,
      mailer,
      { eventId: event.id, participantId: participant.id, kind: "invitation" },
      invitationEmail(participant.email, participant.name, event, `${config.appUrl}/p#${token}`),
    )

  const admin = new Hono<AdminEnv>()
    .use(requireAdmin)
    .get("/", (c) => c.json(loadAdminView(db, c.get("event").id)))
    .patch("/", zValidator("json", eventDetails), (c) => {
      const eventId = c.get("event").id
      db.update(events).set(c.req.valid("json")).where(eq(events.id, eventId)).run()
      return c.json(loadAdminView(db, eventId))
    })
    .delete("/", (c) => {
      db.delete(events).where(eq(events.id, c.get("event").id)).run()
      return c.body(null, 204)
    })
    .post("/participants", requireDraft, zValidator("json", addParticipantBody), async (c) => {
      const event = c.get("event")
      const body = c.req.valid("json")

      const duplicate = findDuplicate(db, event.id, body)
      if (duplicate) return fail(c, 409, duplicate)
      const known = participantIdsOf(db, event.id)
      if (!body.excludedIds.every((id) => known.has(id))) {
        return fail(c, 400, "unknown_participant")
      }

      const { token, hash } = newToken()
      const participant = db.transaction((tx) => {
        const [row] = tx
          .insert(participants)
          .values({
            eventId: event.id,
            name: body.name,
            nameKey: nameKey(body.name),
            email: body.email,
            emailKey: emailKey(body.email),
            linkTokenHash: hash,
          })
          .returning()
          .all()
        replaceExclusions(tx, event.id, row.id, body.excludedIds)
        return row
      })

      await sendInvitation(event, participant, token)
      return c.json(loadAdminView(db, event.id), 201)
    })
    .patch(
      "/participants/:participantId",
      zValidator("json", updateParticipantBody),
      async (c) => {
        const event = c.get("event")
        const participant = findParticipant(db, event.id, c.req.param("participantId"))
        if (!participant) return fail(c, 404, "unknown_participant")
        const body = c.req.valid("json")

        const emailChanged =
          body.email !== undefined && emailKey(body.email) !== participant.emailKey
        // Moving a Drawn Participant's link to a new address also resends their Result Notice (milestone 7).
        if (emailChanged && event.status === "drawn") return fail(c, 409, "event_drawn")

        const duplicate = findDuplicate(db, event.id, body, participant.id)
        if (duplicate) return fail(c, 409, duplicate)

        const rotated = emailChanged ? newToken() : null
        const [updated] = db
          .update(participants)
          .set({
            ...(body.name !== undefined && { name: body.name, nameKey: nameKey(body.name) }),
            ...(body.email !== undefined && { email: body.email, emailKey: emailKey(body.email) }),
            ...(rotated && { linkTokenHash: rotated.hash }),
          })
          .where(eq(participants.id, participant.id))
          .returning()
          .all()

        if (rotated) await sendInvitation(event, updated, rotated.token)
        return c.json(loadAdminView(db, event.id))
      },
    )
    .delete("/participants/:participantId", requireDraft, (c) => {
      const event = c.get("event")
      const participant = findParticipant(db, event.id, c.req.param("participantId"))
      if (!participant) return fail(c, 404, "unknown_participant")
      db.delete(participants).where(eq(participants.id, participant.id)).run()
      return c.json(loadAdminView(db, event.id))
    })
    .put(
      "/participants/:participantId/exclusions",
      requireDraft,
      zValidator("json", exclusionsBody),
      (c) => {
        const event = c.get("event")
        const participant = findParticipant(db, event.id, c.req.param("participantId"))
        if (!participant) return fail(c, 404, "unknown_participant")
        const { excludedIds } = c.req.valid("json")
        const known = participantIdsOf(db, event.id)
        if (!excludedIds.every((id) => known.has(id) && id !== participant.id)) {
          return fail(c, 400, "unknown_participant")
        }
        db.transaction((tx) => replaceExclusions(tx, event.id, participant.id, excludedIds))
        return c.json(loadAdminView(db, event.id))
      },
    )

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
        adminLinkEmail(event.organizerEmail, event.name, adminUrl),
      )
      const response: CreateEventResponse = {
        eventId: event.id,
        adminToken: token,
        adminLinkDelivery,
      }
      return c.json(response, 201)
    })
    .route("/admin/events/:eventId", admin)
}

export type AppType = ReturnType<typeof createApp>
