import { zValidator } from "@hono/zod-validator"
import { and, eq } from "drizzle-orm"
import { Hono } from "hono"
import { createMiddleware } from "hono/factory"
import { z } from "zod"
import type { CreateEventResponse, EventView } from "../shared/api"
import type { Config } from "./config"
import type { Db } from "./db"
import { events } from "./db/schema"
import { deliver } from "./mail/deliveries"
import type { Mailer } from "./mail/mailer"
import { adminLinkEmail } from "./mail/templates"
import { hashToken, newToken } from "./tokens"

export type Deps = { db: Db; mailer: Mailer; config: Config }

type EventRow = typeof events.$inferSelect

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

const createEventBody = eventDetails.extend({
  organizerEmail: z.email().trim().toLowerCase(),
})

function toEventView(event: EventRow): EventView {
  return {
    id: event.id,
    name: event.name,
    date: event.date,
    budget: event.budget,
    notes: event.notes,
    organizerEmail: event.organizerEmail,
    status: event.status,
    drawnAt: event.drawnAt?.toISOString() ?? null,
  }
}
export function createApp({ db, mailer, config }: Deps) {
  const requireAdmin = createMiddleware<{ Variables: { event: EventRow } }>(
    async (c, next) => {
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
      if (!event) return c.json({ error: "unauthorized" as const }, 401)
      c.set("event", event)
      await next()
    },
  )

  const admin = new Hono<{ Variables: { event: EventRow } }>()
    .use(requireAdmin)
    .get("/", (c) => c.json({ event: toEventView(c.get("event")) }))
    .patch("/", zValidator("json", eventDetails), (c) => {
      const [event] = db
        .update(events)
        .set(c.req.valid("json"))
        .where(eq(events.id, c.get("event").id))
        .returning()
        .all()
      return c.json({ event: toEventView(event) })
    })
    .delete("/", (c) => {
      db.delete(events).where(eq(events.id, c.get("event").id)).run()
      return c.body(null, 204)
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
