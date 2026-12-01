import { describe, expect, it } from "vitest"
import {
  allowedRecipients,
  checkFeasibility,
  draw,
  exclusionKey,
  spliceJoin,
  spliceWithdraw,
  type Assignment,
  type Exclusion,
  type Rng,
} from "./draw"

function seeded(seed: number): Rng {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

function randomExclusions(people: string[], density: number, rng: Rng): Exclusion[] {
  const result: Exclusion[] = []
  for (let i = 0; i < people.length; i++)
    for (let j = i + 1; j < people.length; j++)
      if (rng() < density) result.push([people[i], people[j]])
  return result
}

function bruteForceFeasible(people: string[], exclusions: Exclusion[]): boolean {
  const excluded = new Set(exclusions.map(([a, b]) => exclusionKey(a, b)))
  const used = new Set<string>()
  const assign = (i: number): boolean => {
    if (i === people.length) return true
    for (const r of people) {
      if (r === people[i] || used.has(r) || excluded.has(exclusionKey(people[i], r))) continue
      used.add(r)
      if (assign(i + 1)) return true
      used.delete(r)
    }
    return false
  }
  return assign(0)
}

function expectValidDraw(people: string[], exclusions: Exclusion[], result: Assignment[]) {
  const excluded = new Set(exclusions.map(([a, b]) => exclusionKey(a, b)))
  expect(result).toHaveLength(people.length)
  expect(new Set(result.map((a) => a.giverId))).toEqual(new Set(people))
  expect(new Set(result.map((a) => a.recipientId))).toEqual(new Set(people))
  for (const { giverId, recipientId } of result) {
    expect(giverId).not.toBe(recipientId)
    expect(excluded.has(exclusionKey(giverId, recipientId))).toBe(false)
  }
}

describe("allowedRecipients", () => {
  it("never allows self and applies Exclusions in both directions", () => {
    const allowed = allowedRecipients(["ana", "ben", "carl"], [["ana", "ben"]])
    expect(allowed.get("ana")).toEqual(["carl"])
    expect(allowed.get("ben")).toEqual(["carl"])
    expect(allowed.get("carl")).toEqual(["ana", "ben"])
  })
})

describe("checkFeasibility", () => {
  it("requires at least 3 Participants", () => {
    expect(checkFeasibility(["ana", "ben"], [])).toEqual({
      feasible: false,
      reason: "too_few_participants",
    })
  })

  it("accepts a group with no Exclusions", () => {
    expect(checkFeasibility(ids(3), [])).toEqual({ feasible: true })
  })

  it("names a Participant excluded from everyone", () => {
    const result = checkFeasibility(
      ["ana", "ben", "carl", "dana"],
      [["ana", "ben"], ["ana", "carl"], ["ana", "dana"]],
    )
    expect(result).toMatchObject({ feasible: false, reason: "over_constrained" })
    if (result.feasible || result.reason !== "over_constrained") return
    expect(result.participantIds).toContain("ana")
    expect(result.sharedRecipientIds).toEqual([])
  })

  it("rejects a group where every row has an option but no complete draw exists", () => {
    const people = ["ana", "ben", "carl", "dana"]
    const exclusions: Exclusion[] = [["ana", "ben"], ["ana", "carl"], ["ben", "carl"]]
    for (const giver of ["ana", "ben", "carl"]) {
      expect(allowedRecipients(people, exclusions).get(giver)).toEqual(["dana"])
    }

    const result = checkFeasibility(people, exclusions)
    expect(result).toMatchObject({ feasible: false, reason: "over_constrained" })
    if (result.feasible || result.reason !== "over_constrained") return
    expect(result.sharedRecipientIds).toEqual(["dana"])
    expect(result.participantIds.length).toBeGreaterThan(result.sharedRecipientIds.length)
    for (const p of result.participantIds) expect(["ana", "ben", "carl"]).toContain(p)
  })

  it("agrees with brute force, and its explanation is a real over-constrained group", () => {
    const rng = seeded(42)
    for (let trial = 0; trial < 500; trial++) {
      const people = ids(3 + Math.floor(rng() * 5))
      const exclusions = randomExclusions(people, rng() * 0.8, rng)
      const result = checkFeasibility(people, exclusions)
      expect(result.feasible).toBe(bruteForceFeasible(people, exclusions))

      if (!result.feasible && result.reason === "over_constrained") {
        const allowed = allowedRecipients(people, exclusions)
        const shared = new Set(result.sharedRecipientIds)
        expect(result.participantIds.length).toBeGreaterThan(shared.size)
        for (const p of result.participantIds) {
          for (const r of allowed.get(p)!) expect(shared.has(r)).toBe(true)
        }
      }
    }
  })
})

describe("draw", () => {
  it("returns a valid set of Assignments whenever the Event is Feasible", () => {
    const rng = seeded(7)
    for (let trial = 0; trial < 500; trial++) {
      const people = ids(3 + Math.floor(rng() * 10))
      const exclusions = randomExclusions(people, rng() * 0.7, rng)
      const result = draw(people, exclusions, rng)
      if (checkFeasibility(people, exclusions).feasible) {
        expect(result).not.toBeNull()
        expectValidDraw(people, exclusions, result!)
      } else {
        expect(result).toBeNull()
      }
    }
  })

  it("produces different outcomes across draws", () => {
    const rng = seeded(1)
    const outcomes = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const result = draw(ids(5), [], rng)!
      outcomes.add(JSON.stringify([...result].sort((a, b) => a.giverId.localeCompare(b.giverId))))
    }
    // 5 people have 44 arrangements in which nobody gets themselves.
    expect(outcomes.size).toBeGreaterThan(30)
  })
})

describe("spliceJoin", () => {
  const circle: Assignment[] = [
    { giverId: "ana", recipientId: "ben" },
    { giverId: "ben", recipientId: "carl" },
    { giverId: "carl", recipientId: "ana" },
  ]

  it("changes exactly one Assignment, preferring a Giver who has not Viewed", () => {
    const result = spliceJoin(circle, "new", [], new Set(["ana", "carl"]), seeded(3))
    expect(result).toEqual({
      ok: true,
      removed: { giverId: "ben", recipientId: "carl" },
      added: [
        { giverId: "ben", recipientId: "new" },
        { giverId: "new", recipientId: "carl" },
      ],
    })
  })

  it("falls back to a Giver who has Viewed when nobody else is compatible", () => {
    const result = spliceJoin(circle, "new", [["new", "ben"]], new Set(["ana", "carl"]), seeded(3))
    expect(result).toMatchObject({ ok: true, removed: { giverId: "carl", recipientId: "ana" } })
  })

  it("respects the newcomer's Exclusions on both sides of the Splice", () => {
    const result = spliceJoin(circle, "new", [["new", "ana"], ["new", "ben"]], new Set(), seeded(3))
    expect(result).toEqual({ ok: false, reason: "no_compatible_assignment" })
  })
})

describe("spliceWithdraw", () => {
  const four: Assignment[] = [
    { giverId: "ana", recipientId: "ben" },
    { giverId: "ben", recipientId: "carl" },
    { giverId: "carl", recipientId: "dana" },
    { giverId: "dana", recipientId: "ana" },
  ]

  it("connects the leaving Participant's Giver to their Recipient", () => {
    expect(spliceWithdraw(four, "ben", [])).toEqual({
      ok: true,
      removed: [
        { giverId: "ana", recipientId: "ben" },
        { giverId: "ben", recipientId: "carl" },
      ],
      added: { giverId: "ana", recipientId: "carl" },
    })
  })

  it("requires a Reset when that connection is excluded", () => {
    expect(spliceWithdraw(four, "ben", [["carl", "ana"]])).toEqual({ ok: false, reason: "excluded" })
  })

  it("requires a Reset when leaving a two-person circle", () => {
    const twoCircles: Assignment[] = [
      { giverId: "ana", recipientId: "ben" },
      { giverId: "ben", recipientId: "ana" },
      { giverId: "carl", recipientId: "dana" },
      { giverId: "dana", recipientId: "carl" },
    ]
    expect(spliceWithdraw(twoCircles, "ana", [])).toEqual({ ok: false, reason: "two_person_circle" })
  })

  it("refuses to go below the minimum number of Participants", () => {
    const three = four.slice(0, 2).concat({ giverId: "carl", recipientId: "ana" })
    expect(spliceWithdraw(three, "ben", [])).toEqual({ ok: false, reason: "too_few_participants" })
  })
})
