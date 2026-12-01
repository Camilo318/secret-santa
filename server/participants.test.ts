import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import { events, exclusions, participants } from "./db/schema"
import { hashToken } from "./tokens"
import { setup } from "./test-helpers"

const linkToken = (text: string) => text.match(/\/p#([\w-]+)/)?.[1]

describe("adding Participants", () => {
  it("emails an Invitation with a personal link whose token is stored only as a hash", async () => {
    const { db, sent, organizer } = setup()
    const { add } = await organizer()
    const ana = await add("Ana")

    expect(ana.status).toBe(201)
    expect(ana.body.participants).toEqual([
      { id: ana.id, name: "Ana", email: "ana@example.com", lastDelivery: "sent", viewed: false, selfRegistered: false },
    ])

    const invitation = sent.at(-1)!
    expect(invitation.to).toBe("ana@example.com")
    expect(invitation.text).toContain("Hola, Ana:")
    const token = linkToken(invitation.text)!
    expect(invitation.text).toContain(`https://amigo.test/p#${token}`)

    const [row] = db.select().from(participants).all()
    expect(row.linkTokenHash).toBe(hashToken(token))
    expect(JSON.stringify(row)).not.toContain(token)
  })

  it("never returns link tokens, Wishlists or Assignments to the Organizer", async () => {
    const { organizer } = setup()
    const { add } = await organizer()
    const { body } = await add("Ana")
    expect(Object.keys(body.participants[0]).sort()).toEqual([
      "email",
      "id",
      "lastDelivery",
      "name",
      "selfRegistered",
      "viewed",
    ])
    expect(Object.keys(body).sort()).toEqual(["event", "exclusions", "joinToken", "participants"])
  })

  it("rejects a name or email already used in the Event, ignoring case and extra spaces", async () => {
    const { organizer } = setup()
    const { call, add } = await organizer()
    await add("Ana María")

    const sameName = await call("POST", "/participants", { name: "  ana   MARÍA ", email: "otra@example.com" })
    expect(sameName).toMatchObject({ status: 409, body: { error: "duplicate_name" } })

    const sameEmail = await call("POST", "/participants", { name: "Otra", email: "ANA.MARIA@example.com" })
    expect(sameEmail).toMatchObject({ status: 409, body: { error: "duplicate_email" } })
  })

  it("stores the newcomer's Exclusions once per pair", async () => {
    const { db, organizer } = setup()
    const { add } = await organizer()
    const ana = await add("Ana")
    const ben = await add("Ben")
    const carl = await add("Carl", [ana.id, ben.id])

    expect(carl.body.exclusions).toHaveLength(2)
    for (const [a, b] of carl.body.exclusions) expect(a < b).toBe(true)
    expect(db.select().from(exclusions).all()).toHaveLength(2)
  })

  it("rejects Exclusions with people outside the Event", async () => {
    const { organizer } = setup()
    const { add } = await organizer()
    expect((await add("Ana", ["someone-else"])).body).toMatchObject({ error: "unknown_participant" })
  })
})

describe("editing Exclusions", () => {
  it("replaces one Participant's Exclusions in both directions without touching others", async () => {
    const { organizer } = setup()
    const { call, add } = await organizer()
    const ana = await add("Ana")
    const ben = await add("Ben", [ana.id])
    const carl = await add("Carl")
    const dana = await add("Dana", [carl.id])

    const res = await call("PUT", `/participants/${ana.id}/exclusions`, { excludedIds: [carl.id] })
    const pairs = res.body.exclusions.map((pair) => [...pair].sort().join("+")).sort()
    expect(pairs).toEqual(
      [[ana.id, carl.id], [carl.id, dana.id]].map((pair) => pair.sort().join("+")).sort(),
    )
    expect(pairs.some((p) => p.includes(ben.id))).toBe(false)
  })

  it("rejects excluding someone from themselves", async () => {
    const { organizer } = setup()
    const { call, add } = await organizer()
    const ana = await add("Ana")
    const res = await call("PUT", `/participants/${ana.id}/exclusions`, { excludedIds: [ana.id] })
    expect(res).toMatchObject({ status: 400, body: { error: "unknown_participant" } })
  })
})

describe("changing and removing Participants", () => {
  it("renames without sending email", async () => {
    const { sent, organizer } = setup()
    const { call, add } = await organizer()
    const ana = await add("Ana")
    const before = sent.length

    const res = await call("PATCH", `/participants/${ana.id}`, { name: "Ana María" })
    expect(res.body.participants[0].name).toBe("Ana María")
    expect(sent).toHaveLength(before)
  })

  it("changing the email creates a new link, kills the old one and re-sends the Invitation", async () => {
    const { db, sent, organizer } = setup()
    const { call, add } = await organizer()
    const ana = await add("Ana")
    const oldToken = linkToken(sent.at(-1)!.text)!

    await call("PATCH", `/participants/${ana.id}`, { email: "ana.nueva@example.com" })
    const invitation = sent.at(-1)!
    const newToken = linkToken(invitation.text)!

    expect(invitation.to).toBe("ana.nueva@example.com")
    expect(newToken).not.toBe(oldToken)
    const row = db.select().from(participants).where(eq(participants.id, ana.id)).get()!
    expect(row.linkTokenHash).toBe(hashToken(newToken))
  })

  it("removing a Participant removes their Exclusions", async () => {
    const { organizer } = setup()
    const { call, add } = await organizer()
    const ana = await add("Ana")
    await add("Ben", [ana.id])

    const res = await call("DELETE", `/participants/${ana.id}`)
    expect(res.body.participants.map((p) => p.name)).toEqual(["Ben"])
    expect(res.body.exclusions).toEqual([])
  })
})

describe("after the Draw", () => {
  it("locks adding, removing and Exclusion changes until Late Join and Withdrawal exist", async () => {
    const { db, organizer } = setup()
    const { eventId, call, add } = await organizer()
    const ana = await add("Ana")
    db.update(events).set({ status: "drawn" }).where(eq(events.id, eventId)).run()

    expect((await add("Ben")).status).toBe(409)
    expect((await call("DELETE", `/participants/${ana.id}`)).status).toBe(409)
    expect((await call("PUT", `/participants/${ana.id}/exclusions`, { excludedIds: [] })).status).toBe(409)
    expect((await call("PATCH", `/participants/${ana.id}`, { name: "Ana María" })).status).toBe(200)
  })
})
