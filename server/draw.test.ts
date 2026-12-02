import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { ParticipantPageView } from "../shared/api"
import { assignments, events } from "./db/schema"
import type { EmailMessage } from "./mail/mailer"
import { setup } from "./test-helpers"

const linkToken = (text: string) => text.match(/\/p#([\w-]+)/)?.[1]

async function drawnEvent(names = ["Ana", "Ben", "Carl", "Dana"]) {
  const ctx = setup()
  const org = await ctx.organizer()
  const ids: Record<string, string> = {}
  for (const name of names) ids[name] = (await org.add(name)).id
  const invitations = new Map(ctx.sent.map((m) => [m.to, m]))
  const before = ctx.sent.length
  const res = await org.call("POST", "/draw")
  const notices = ctx.sent.slice(before)

  const me = async (token: string | undefined, method = "GET", path = "", body?: unknown) => {
    const r = await ctx.request(method, `/me${path}`, body, token)
    return { status: r.status, body: (await r.json()) as ParticipantPageView & { error?: string } }
  }
  const tokenOf = (name: string) =>
    linkToken(notices.find((m) => m.to.startsWith(`${name.toLowerCase()}@`))!.text)!

  return { ...ctx, ...org, ids, res, invitations, notices, me, tokenOf }
}

describe("the Draw", () => {
  it("saves one Assignment per Participant, respecting Exclusions, and locks the Event", async () => {
    const ctx = setup()
    const { eventId, add, call } = await ctx.organizer()
    const ana = await add("Ana")
    const ben = await add("Ben", [ana.id])
    const carl = await add("Carl", [ana.id])
    await add("Dana")

    const res = await call("POST", "/draw")
    expect(res.status).toBe(200)
    expect(res.body.event.status).toBe("drawn")
    expect(res.body.event.drawnAt).not.toBeNull()

    const rows = ctx.db.select().from(assignments).where(eq(assignments.eventId, eventId)).all()
    expect(rows).toHaveLength(4)
    expect(new Set(rows.map((r) => r.recipientId)).size).toBe(4)
    for (const { giverId, recipientId } of rows) {
      expect(giverId).not.toBe(recipientId)
      const pair = new Set([giverId, recipientId])
      expect(pair.has(ana.id) && (pair.has(ben.id) || pair.has(carl.id))).toBe(false)
    }
  })

  it("never tells the Organizer who gives to whom", async () => {
    const { res } = await drawnEvent()
    expect(Object.keys(res.body).sort()).toEqual(["event", "exclusions", "joinToken", "participants"])
    expect(JSON.stringify(res.body)).not.toMatch(/recipient|giver|wishlist/i)
  })

  it("refuses a Draw that is not Feasible, without changing anything", async () => {
    const { db, sent, organizer } = setup()
    const { eventId, add, call } = await organizer()
    const ana = await add("Ana")
    await add("Ben", [ana.id])
    await add("Carl", [ana.id])
    const before = sent.length

    expect(await call("POST", "/draw")).toMatchObject({ status: 409, body: { error: "not_feasible" } })
    expect(db.select().from(events).where(eq(events.id, eventId)).get()!.status).toBe("draft")
    expect(db.select().from(assignments).all()).toEqual([])
    expect(sent).toHaveLength(before)
  })

  it("refuses with fewer than 3 Participants", async () => {
    const { organizer } = setup()
    const { add, call } = await organizer()
    await add("Ana")
    await add("Ben")
    expect((await call("POST", "/draw")).body.error).toBe("not_feasible")
  })

  it("can only happen once", async () => {
    const { call } = await drawnEvent()
    expect(await call("POST", "/draw")).toMatchObject({ status: 409, body: { error: "event_drawn" } })
  })

  it("requires the Admin Link", async () => {
    const { request, eventId, tokenOf } = await drawnEvent()
    const res = await request("POST", `/admin/events/${eventId}/draw`, undefined, tokenOf("Ana"))
    expect(res.status).toBe(401)
  })
})

describe("Result Notices", () => {
  it("go to every Participant, with the same link as their Invitation", async () => {
    const { notices, invitations } = await drawnEvent()
    expect(notices.map((m) => m.to).sort()).toEqual([
      "ana@example.com",
      "ben@example.com",
      "carl@example.com",
      "dana@example.com",
    ])
    for (const notice of notices) {
      expect(linkToken(notice.text)).toBe(linkToken(invitations.get(notice.to)!.text))
    }
  })

  it("never name anyone but the person they are addressed to", async () => {
    const names = ["Ana", "Ben", "Carl", "Dana"]
    const { notices } = await drawnEvent(names)
    const others = (m: EmailMessage) => names.filter((n) => !m.to.startsWith(n.toLowerCase()))
    for (const notice of notices) {
      for (const name of others(notice)) {
        expect(notice.text).not.toContain(name)
        expect(notice.html).not.toContain(name)
        expect(notice.subject).not.toContain(name)
      }
    }
  })

  it("are recorded as deliveries", async () => {
    const { res } = await drawnEvent()
    expect(res.body.participants.every((p) => p.lastDelivery?.status === "sent")).toBe(true)
  })
})

describe("the Participant page", () => {
  it("shows only the Participant's own Recipient", async () => {
    const { db, eventId, ids, me, tokenOf } = await drawnEvent()
    const rows = db.select().from(assignments).where(eq(assignments.eventId, eventId)).all()
    const nameOf = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name]))

    for (const { giverId, recipientId } of rows) {
      const { status, body } = await me(tokenOf(nameOf[giverId]))
      expect(status).toBe(200)
      expect(body.me.name).toBe(nameOf[giverId])
      expect(body.recipient).toEqual({ name: nameOf[recipientId], wishlist: "" })
      expect(JSON.stringify(body)).not.toContain("@example.com")
      expect(body).not.toHaveProperty("event.organizerEmail")
    }
  })

  it("shows every Participant the Exclusions, before and after the Draw, without emails", async () => {
    const { sent, organizer, request } = setup()
    const { add, call } = await organizer()
    const ana = await add("Ana")
    const ben = await add("Ben", [ana.id])
    await add("Carl")
    await add("Dana")
    const token = linkToken(sent.find((m) => m.to.startsWith("ana@"))!.text)

    const before = (await (await request("GET", "/me", undefined, token)).json()) as ParticipantPageView
    expect(before.participants).toEqual([
      { id: ana.id, name: "Ana" },
      { id: ben.id, name: "Ben" },
      { id: expect.any(String), name: "Carl" },
      { id: expect.any(String), name: "Dana" },
    ])
    expect(before.exclusions).toHaveLength(1)
    expect(new Set(before.exclusions[0])).toEqual(new Set([ana.id, ben.id]))
    expect(JSON.stringify(before)).not.toContain("@example.com")

    await call("POST", "/draw")
    const after = (await (await request("GET", "/me", undefined, token)).json()) as ParticipantPageView
    expect(after.participants.map((p) => p.name)).toEqual(["Ana", "Ben", "Carl", "Dana"])
    expect(after.exclusions).toEqual(before.exclusions)
    expect(after.recipient).not.toBeNull()
    expect(JSON.stringify(after)).not.toContain("@example.com")
  })

  it("before the Draw has no Recipient and is not Viewed", async () => {
    const { sent, organizer, request } = setup()
    const { add } = await organizer()
    await add("Ana")
    const res = await request("GET", "/me", undefined, linkToken(sent.at(-1)!.text))
    const body = (await res.json()) as ParticipantPageView
    expect(body).toMatchObject({ me: { name: "Ana" }, recipient: null, viewedAt: null })
    expect(body.event.status).toBe("draft")
  })

  it("records the first view after the Draw, once, and the Organizer sees only that", async () => {
    const { me, tokenOf, call } = await drawnEvent()
    const first = await me(tokenOf("Ana"))
    expect(first.body.viewedAt).not.toBeNull()
    const again = await me(tokenOf("Ana"))
    expect(again.body.viewedAt).toBe(first.body.viewedAt)

    const { body } = await call("GET", "")
    expect(body.participants.map((p) => [p.name, p.viewed])).toEqual([
      ["Ana", true],
      ["Ben", false],
      ["Carl", false],
      ["Dana", false],
    ])
  })

  it("rejects a missing or unknown link", async () => {
    const { me } = await drawnEvent()
    expect((await me(undefined)).status).toBe(401)
    expect((await me("not-a-real-token")).status).toBe(401)
  })

  it("stops working when the Organizer changes the email", async () => {
    const { sent, organizer, request } = setup()
    const { add, call } = await organizer()
    const ana = await add("Ana")
    const oldToken = linkToken(sent.at(-1)!.text)
    await call("PATCH", `/participants/${ana.id}`, { email: "ana.nueva@example.com" })
    const newToken = linkToken(sent.at(-1)!.text)

    expect((await request("GET", "/me", undefined, oldToken)).status).toBe(401)
    expect((await request("GET", "/me", undefined, newToken)).status).toBe(200)
  })
})

describe("Wishlists", () => {
  it("can be written before the Draw", async () => {
    const { sent, organizer, request } = setup()
    const { add } = await organizer()
    await add("Ana")
    const token = linkToken(sent.at(-1)!.text)
    const res = await request("PUT", "/me/wishlist", { wishlist: "  Libros de cocina  " }, token)
    expect(((await res.json()) as ParticipantPageView).me.wishlist).toBe("Libros de cocina")
  })

  it("are visible only to the Giver", async () => {
    const { db, eventId, ids, me, tokenOf, call } = await drawnEvent()
    await me(tokenOf("Ana"), "PUT", "/wishlist", { wishlist: "Una bufanda" })

    const nameOf = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name]))
    const giverOfAna = db
      .select()
      .from(assignments)
      .where(eq(assignments.eventId, eventId))
      .all()
      .find((a) => a.recipientId === ids.Ana)!.giverId

    for (const name of Object.keys(ids).filter((n) => n !== "Ana")) {
      const { body } = await me(tokenOf(name))
      const seesIt = JSON.stringify(body).includes("Una bufanda")
      expect(seesIt).toBe(nameOf[giverOfAna] === name)
    }
    expect(JSON.stringify((await call("GET", "")).body)).not.toContain("Una bufanda")
  })

  it("are limited in length", async () => {
    const { me, tokenOf } = await drawnEvent()
    const res = await me(tokenOf("Ana"), "PUT", "/wishlist", { wishlist: "x".repeat(2001) })
    expect(res.status).toBe(400)
  })
})
