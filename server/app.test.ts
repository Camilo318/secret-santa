import { describe, expect, it } from "vitest"
import { createApp } from "./app"
import { loadConfig } from "./config"
import { createDb } from "./db"
import { emailDeliveries, events } from "./db/schema"
import type { EmailMessage, Mailer } from "./mail/mailer"

function setup({ failSending = false } = {}) {
  const sent: EmailMessage[] = []
  const mailer: Mailer = {
    async send(message) {
      if (failSending) throw new Error("SMTP down")
      sent.push(message)
      return { providerMessageId: `msg-${sent.length}` }
    },
  }
  const db = createDb(":memory:")
  const config = loadConfig({ APP_URL: "https://amigo.test" })
  const app = createApp({ db, mailer, config })

  const request = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(`/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  const createEvent = async (overrides: Record<string, unknown> = {}) => {
    const res = await request("POST", "/events", {
      name: "Navidad García",
      organizerEmail: "Organizer@Example.com",
      ...overrides,
    })
    return { res, body: (await res.json()) as { eventId: string; adminToken: string; adminLinkDelivery: string } }
  }

  return { db, sent, request, createEvent }
}

describe("creating an Event", () => {
  it("stores only a hash of the Admin Link token and emails the link to the Organizer", async () => {
    const { db, sent, createEvent } = setup()
    const { res, body } = await createEvent({ date: "2026-12-24", budget: "$50.000" })

    expect(res.status).toBe(201)
    expect(body.adminLinkDelivery).toBe("sent")
    expect(sent).toHaveLength(1)
    expect(sent[0].to).toBe("organizer@example.com")
    expect(sent[0].text).toContain(`https://amigo.test/admin/${body.eventId}#${body.adminToken}`)

    const [stored] = db.select().from(events).all()
    expect(stored.adminTokenHash).not.toContain(body.adminToken)
    expect(JSON.stringify(stored)).not.toContain(body.adminToken)
  })

  it("still creates the Event when the email cannot be sent, and records the failure", async () => {
    const { db, createEvent } = setup({ failSending: true })
    const { res, body } = await createEvent()

    expect(res.status).toBe(201)
    expect(body.adminLinkDelivery).toBe("failed")
    expect(db.select().from(emailDeliveries).all()).toMatchObject([
      { kind: "admin_link", status: "failed" },
    ])
  })

  it("rejects a missing name or an invalid email", async () => {
    const { createEvent } = setup()
    expect((await createEvent({ name: "  " })).res.status).toBe(400)
    expect((await createEvent({ organizerEmail: "not-an-email" })).res.status).toBe(400)
  })
})

describe("Organizer access", () => {
  it("returns the Event only with its own Admin Link token", async () => {
    const { request, createEvent } = setup()
    const first = (await createEvent()).body
    const second = (await createEvent({ name: "Oficina" })).body

    const ok = await request("GET", `/admin/events/${first.eventId}`, undefined, first.adminToken)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ event: { name: "Navidad García", status: "draft" } })

    expect((await request("GET", `/admin/events/${first.eventId}`)).status).toBe(401)
    expect(
      (await request("GET", `/admin/events/${first.eventId}`, undefined, second.adminToken)).status,
    ).toBe(401)
  })

  it("edits Event details, turning empty optional fields into nothing", async () => {
    const { request, createEvent } = setup()
    const { eventId, adminToken } = (await createEvent({ budget: "$50.000" })).body

    const res = await request(
      "PATCH",
      `/admin/events/${eventId}`,
      { name: "Navidad 2026", date: "2026-12-24", budget: "", notes: "Traer postre" },
      adminToken,
    )
    expect(await res.json()).toMatchObject({
      event: { name: "Navidad 2026", date: "2026-12-24", budget: null, notes: "Traer postre" },
    })
  })

  it("deletes the Event and everything that belongs to it", async () => {
    const { db, request, createEvent } = setup()
    const { eventId, adminToken } = (await createEvent()).body

    expect((await request("DELETE", `/admin/events/${eventId}`, undefined, adminToken)).status).toBe(204)
    expect(db.select().from(events).all()).toHaveLength(0)
    expect(db.select().from(emailDeliveries).all()).toHaveLength(0)
    expect((await request("GET", `/admin/events/${eventId}`, undefined, adminToken)).status).toBe(401)
  })
})
