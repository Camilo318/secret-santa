import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { JoinPageView, JoinResponse, ParticipantPageView } from "../shared/api"
import { MAX_PARTICIPANTS } from "../shared/participants"
import { participants } from "./db/schema"
import { setup } from "./test-helpers"

const linkToken = (text: string) => text.match(/\/p#([\w-]+)/)?.[1]

async function eventWithJoinLink(options?: Parameters<typeof setup>[0]) {
  const ctx = setup(options)
  const org = await ctx.organizer()
  const joinToken = (await org.call("GET", "")).body.joinToken!
  const join = async (body: unknown, token: string | null = joinToken, method = "POST") => {
    const res = await ctx.request(method, `/join/${org.eventId}`, body, token ?? undefined)
    return { status: res.status, body: (await res.json()) as JoinResponse & { error?: string } }
  }
  return { ...ctx, ...org, joinToken, join }
}

describe("the Join Link", () => {
  it("is available to the Organizer while the Event is a Draft", async () => {
    const { joinToken } = await eventWithJoinLink()
    expect(joinToken).toMatch(/^[\w-]{40,}$/)
  })

  it("shows the Event's public details, never the Organizer's email", async () => {
    const { request, eventId, joinToken } = await eventWithJoinLink()
    const res = await request("GET", `/join/${eventId}`, undefined, joinToken)
    const body = (await res.json()) as JoinPageView
    expect(body.event).toMatchObject({ name: "Navidad García", status: "draft" })
    expect(JSON.stringify(body)).not.toContain("organizer@example.com")
  })

  it("rejects a missing or wrong token, or a token for another Event", async () => {
    const ctx = await eventWithJoinLink()
    const other = await ctx.organizer()
    const otherToken = (await other.call("GET", "")).body.joinToken!

    expect((await ctx.join({ name: "Ana", email: "ana@example.com" }, null)).status).toBe(401)
    expect((await ctx.join({ name: "Ana", email: "ana@example.com" }, "nope")).status).toBe(401)
    expect((await ctx.join({ name: "Ana", email: "ana@example.com" }, otherToken)).status).toBe(401)
  })
})

describe("registering through the Join Link", () => {
  it("creates a Self-registered Participant without Exclusions and emails their Invitation", async () => {
    const { join, call, sent, request } = await eventWithJoinLink()
    const res = await join({ name: "  Ana   María ", email: "Ana@Example.com" })
    expect(res).toEqual({ status: 201, body: { result: "registered", delivery: "sent" } })

    const { body } = await call("GET", "")
    expect(body.participants).toEqual([
      expect.objectContaining({ name: "Ana María", email: "ana@example.com", selfRegistered: true }),
    ])
    expect(body.exclusions).toEqual([])

    const invitation = sent.at(-1)!
    expect(invitation.to).toBe("ana@example.com")
    const me = await request("GET", "/me", undefined, linkToken(invitation.text))
    expect(((await me.json()) as ParticipantPageView).me.name).toBe("Ana María")
  })

  it("never returns the Participant Link to whoever is registering", async () => {
    const { join, sent } = await eventWithJoinLink()
    const res = await join({ name: "Ana", email: "ana@example.com" })
    expect(JSON.stringify(res.body)).not.toContain(linkToken(sent.at(-1)!.text)!)
  })

  it("re-sends the existing link when the email is already in the Event", async () => {
    const { join, add, sent, db } = await eventWithJoinLink()
    await add("Ana")
    const original = linkToken(sent.at(-1)!.text)

    const res = await join({ name: "Otra Persona", email: " ANA@example.com" })
    expect(res).toEqual({ status: 200, body: { result: "already_registered", delivery: "sent" } })
    const resend = sent.at(-1)!
    expect(resend.to).toBe("ana@example.com")
    expect(resend.text).toContain("Hola, Ana:")
    expect(linkToken(resend.text)).toBe(original)
    expect(db.select().from(participants).all()).toHaveLength(1)
  })

  it("asks for a different name when the name is taken", async () => {
    const { join, add } = await eventWithJoinLink()
    await add("Ana")
    const res = await join({ name: "ana", email: "otra.ana@example.com" })
    expect(res).toMatchObject({ status: 409, body: { error: "duplicate_name" } })
  })

  it("validates name and email", async () => {
    const { join } = await eventWithJoinLink()
    expect((await join({ name: " ", email: "ana@example.com" })).status).toBe(400)
    expect((await join({ name: "Ana", email: "not-an-email" })).status).toBe(400)
  })

  it("is closed by the Draw", async () => {
    const { join, add, call } = await eventWithJoinLink()
    await add("Ana")
    await add("Ben")
    await add("Carl")
    await call("POST", "/draw")

    expect((await call("GET", "")).body.joinToken).toBeNull()
    const res = await join({ name: "Dana", email: "dana@example.com" })
    expect(res).toMatchObject({ status: 409, body: { error: "event_drawn" } })
  })

  it("stops accepting the old link once the Organizer replaces it", async () => {
    const { join, call, joinToken } = await eventWithJoinLink()
    const rotated = await call("POST", "/join-link/rotate")
    expect(rotated.body.joinToken).not.toBe(joinToken)

    expect((await join({ name: "Ana", email: "ana@example.com" })).status).toBe(401)
    const res = await join({ name: "Ana", email: "ana@example.com" }, rotated.body.joinToken)
    expect(res.status).toBe(201)
  })

  it("is rate limited per Event, including re-sends", async () => {
    const { join } = await eventWithJoinLink({ joinLimit: { limit: 2, windowMs: 60_000 } })
    expect((await join({ name: "Ana", email: "ana@example.com" })).status).toBe(201)
    expect((await join({ name: "Ana", email: "ana@example.com" })).status).toBe(200)
    expect(await join({ name: "Ben", email: "ben@example.com" })).toMatchObject({
      status: 429,
      body: { error: "rate_limited" },
    })
  })

  it(`stops at ${MAX_PARTICIPANTS} Participants, for the Organizer too`, async () => {
    const { join, add, db, eventId } = await eventWithJoinLink()
    db.insert(participants)
      .values(
        Array.from({ length: MAX_PARTICIPANTS }, (_, i) => ({
          eventId,
          name: `P${i}`,
          nameKey: `p${i}`,
          email: `p${i}@example.com`,
          emailKey: `p${i}@example.com`,
          linkTokenHash: `hash-${i}`,
        })),
      )
      .run()

    expect((await join({ name: "Ana", email: "ana@example.com" })).body.error).toBe("event_full")
    expect((await add("Ben")).body.error).toBe("event_full")
    expect(db.select().from(participants).where(eq(participants.eventId, eventId)).all()).toHaveLength(
      MAX_PARTICIPANTS,
    )
  })
})
