import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { ParticipantPageView } from "../shared/api"
import { assignments, events, participants } from "./db/schema"
import { setup } from "./test-helpers"

const linkToken = (text: string) => text.match(/\/p#([\w-]+)/)?.[1]

/** A Drawn Event whose Assignments follow `circles`, e.g. [["Ana", "Ben", "Carl"]] means Ana→Ben→Carl→Ana. */
async function drawnEvent(circles: string[][], exclusions: [string, string][] = []) {
  const ctx = setup()
  const org = await ctx.organizer()
  const ids: Record<string, string> = {}
  for (const name of circles.flat()) ids[name] = (await org.add(name)).id
  for (const [a, b] of exclusions) {
    await org.call("PUT", `/participants/${ids[a]}/exclusions`, { excludedIds: [ids[b]] })
  }
  ctx.db.update(events).set({ status: "drawn", drawnAt: new Date() }).where(eq(events.id, org.eventId)).run()
  ctx.db.insert(assignments)
    .values(
      circles.flatMap((circle) =>
        circle.map((giver, i) => ({
          eventId: org.eventId,
          giverId: ids[giver],
          recipientId: ids[circle[(i + 1) % circle.length]],
        })),
      ),
    )
    .run()
  ctx.sent.length = 0

  const nameOf = (id: string) => Object.entries(ids).find(([, v]) => v === id)?.[0] ?? id
  const arrangement = () =>
    Object.fromEntries(
      ctx.db
        .select()
        .from(assignments)
        .where(eq(assignments.eventId, org.eventId))
        .all()
        .map((a) => [nameOf(a.giverId), nameOf(a.recipientId)]),
    )
  const markViewed = (...names: string[]) => {
    for (const name of names) {
      ctx.db.update(participants).set({ viewedAt: new Date() }).where(eq(participants.id, ids[name])).run()
    }
  }
  const viewedAt = (name: string) =>
    ctx.db.select().from(participants).where(eq(participants.id, ids[name])).get()?.viewedAt ?? null
  const page = async (token: string | undefined) => {
    const res = await ctx.request("GET", "/me", undefined, token)
    return { status: res.status, body: (await res.json()) as ParticipantPageView }
  }

  const add = async (name: string, excludedIds: string[] = []) => {
    const res = await org.add(name, excludedIds)
    if (res.id) ids[name] = res.id
    return res
  }

  return { ...ctx, ...org, add, ids, nameOf, arrangement, markViewed, viewedAt, page }
}

describe("Late Join", () => {
  it("changes exactly one Assignment: A→B becomes A→newcomer→B", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    const before = ctx.arrangement()
    const res = await ctx.add("Eva")
    expect(res.status).toBe(201)

    const after = ctx.arrangement()
    const changed = Object.keys(before).filter((giver) => after[giver] !== before[giver])
    expect(changed).toHaveLength(1)
    const [moved] = changed
    expect(after[moved]).toBe("Eva")
    expect(after.Eva).toBe(before[moved])
    expect(Object.keys(after)).toHaveLength(5)
  })

  it("respects the newcomer's Exclusions", async () => {
    for (let i = 0; i < 20; i++) {
      const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
      await ctx.add("Eva", [ctx.ids.Ana, ctx.ids.Ben])
      const after = ctx.arrangement()
      expect(["Ana", "Ben"]).not.toContain(after.Eva)
      expect(after.Ana).not.toBe("Eva")
      expect(after.Ben).not.toBe("Eva")
    }
  })

  it("prefers moving a Giver who has not Viewed yet", async () => {
    for (let i = 0; i < 20; i++) {
      const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
      ctx.markViewed("Ana", "Ben", "Carl")
      await ctx.add("Eva")
      expect(ctx.arrangement().Dana).toBe("Eva")
    }
  })

  it("sends the newcomer a Result Notice and the moved Giver a change notice, nobody else", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    ctx.markViewed("Ana", "Ben", "Carl")
    await ctx.add("Eva")

    expect(ctx.sent.map((m) => [m.to, m.subject])).toEqual(
      expect.arrayContaining([
        ["eva@example.com", expect.stringContaining("Ya tienes Amigo Secreto")],
        ["dana@example.com", expect.stringContaining("Cambió tu Amigo Secreto")],
      ]),
    )
    expect(ctx.sent).toHaveLength(2)
    for (const message of ctx.sent) {
      expect(message.text).not.toMatch(/Ana|Ben|Carl/)
    }

    const eva = await ctx.page(linkToken(ctx.sent.find((m) => m.to.startsWith("eva"))!.text))
    expect(eva.body.recipient?.name).toBe("Ana")
  })

  it("clears Viewed for the moved Giver, whose Assignment is new to them", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    ctx.markViewed("Ana", "Ben", "Carl", "Dana")
    await ctx.add("Eva")
    const after = ctx.arrangement()
    const moved = Object.keys(after).find((giver) => after[giver] === "Eva")!
    expect(ctx.viewedAt(moved)).toBeNull()
    expect(["Ana", "Ben", "Carl", "Dana"].filter((n) => ctx.viewedAt(n) === null)).toEqual([moved])
  })

  it("requires a Reset when no single Assignment can take the newcomer", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    const before = ctx.arrangement()
    const res = await ctx.add("Eva", [ctx.ids.Ana, ctx.ids.Ben])
    expect(res).toMatchObject({ status: 409, body: { error: "reset_required" } })
    expect(ctx.arrangement()).toEqual(before)
    expect(ctx.db.select().from(participants).all()).toHaveLength(3)
    expect(ctx.sent).toHaveLength(0)
  })
})

describe("Withdrawal", () => {
  it("joins the leaving Participant's Giver to their Recipient", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    ctx.markViewed("Ana", "Carl")
    const res = await ctx.call("DELETE", `/participants/${ctx.ids.Ben}`)
    expect(res.status).toBe(200)
    expect(res.body.participants.map((p) => p.name)).toEqual(["Ana", "Carl", "Dana"])
    expect(ctx.arrangement()).toEqual({ Ana: "Carl", Carl: "Dana", Dana: "Ana" })
    expect(ctx.viewedAt("Ana")).toBeNull()
    expect(ctx.viewedAt("Carl")).not.toBeNull()
  })

  it("emails only the moved Giver, never the person leaving", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    await ctx.call("DELETE", `/participants/${ctx.ids.Ben}`)
    expect(ctx.sent.map((m) => m.to)).toEqual(["ana@example.com"])
    expect(ctx.sent[0].text).not.toMatch(/Ben|Carl|Dana/)
  })

  it("kills the leaving Participant's link", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl", "Dana"]])
    await ctx.call("PATCH", `/participants/${ctx.ids.Ben}`, { email: "ben2@example.com" })
    const token = linkToken(ctx.sent.at(-1)!.text)
    await ctx.call("DELETE", `/participants/${ctx.ids.Ben}`)
    expect((await ctx.page(token)).status).toBe(401)
  })

  it.each([
    ["it would leave fewer than 3", [["Ana", "Ben", "Carl"]], [] as [string, string][]],
    ["the person is in a two-person circle", [["Ana", "Ben"], ["Carl", "Dana", "Eva"]], []],
    ["their Giver and Recipient are excluded", [["Ana", "Ben", "Carl", "Dana"]], [["Ana", "Carl"]]],
  ] as const)("requires a Reset when %s, without saying why", async (_, circles, exclusions) => {
    const ctx = await drawnEvent(
      circles.map((c) => [...c]),
      exclusions.map(([a, b]) => [a, b]),
    )
    const before = ctx.arrangement()
    const res = await ctx.call("DELETE", `/participants/${ctx.ids.Ben}`)
    expect(res).toEqual({ status: 409, body: { error: "reset_required" } })
    expect(ctx.arrangement()).toEqual(before)
    expect(ctx.sent).toHaveLength(0)
  })
})

describe("Reset", () => {
  it("returns the Event to Draft, discarding Assignments and Viewed", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    ctx.markViewed("Ana")
    const res = await ctx.call("POST", "/reset")
    expect(res.status).toBe(200)
    expect(res.body.event).toMatchObject({ status: "draft", drawnAt: null })
    expect(res.body.participants.every((p) => !p.viewed)).toBe(true)
    expect(ctx.arrangement()).toEqual({})
  })

  it("tells only those who had Viewed that their result no longer counts", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    ctx.markViewed("Ana", "Carl")
    await ctx.call("POST", "/reset")
    expect(ctx.sent.map((m) => m.to).sort()).toEqual(["ana@example.com", "carl@example.com"])
    expect(ctx.sent[0].subject).toContain("Se reinició el sorteo")
  })

  it("reopens the Join Link and Exclusion edits, and allows a new Draw", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    const res = await ctx.call("POST", "/reset")
    expect(res.body.joinToken).not.toBeNull()
    const edit = await ctx.call("PUT", `/participants/${ctx.ids.Ana}/exclusions`, { excludedIds: [] })
    expect(edit.status).toBe(200)
    expect((await ctx.call("POST", "/draw")).status).toBe(200)
  })

  it("hides the old Assignment from the Participant page", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    await ctx.call("PATCH", `/participants/${ctx.ids.Ana}`, { email: "ana2@example.com" })
    const token = linkToken(ctx.sent.at(-1)!.text)
    expect((await ctx.page(token)).body.recipient?.name).toBe("Ben")
    await ctx.call("POST", "/reset")
    expect((await ctx.page(token)).body.recipient).toBeNull()
  })

  it("only applies to a Drawn Event", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    await ctx.call("POST", "/reset")
    expect(await ctx.call("POST", "/reset")).toMatchObject({
      status: 409,
      body: { error: "event_not_drawn" },
    })
  })
})

describe("changing an email after the Draw", () => {
  it("replaces the link and sends the Result Notice to the new address", async () => {
    const ctx = await drawnEvent([["Ana", "Ben", "Carl"]])
    await ctx.call("PATCH", `/participants/${ctx.ids.Ana}`, { email: "ana.vieja@example.com" })
    const oldToken = linkToken(ctx.sent.at(-1)!.text)
    await ctx.call("PATCH", `/participants/${ctx.ids.Ana}`, { email: "ana.nueva@example.com" })
    const notice = ctx.sent.at(-1)!

    expect(notice.to).toBe("ana.nueva@example.com")
    expect(notice.subject).toContain("Ya tienes Amigo Secreto")
    expect((await ctx.page(oldToken)).status).toBe(401)
    expect((await ctx.page(linkToken(notice.text))).body.recipient?.name).toBe("Ben")
  })
})
