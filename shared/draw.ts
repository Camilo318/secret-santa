export type ParticipantId = string

export type Exclusion = readonly [ParticipantId, ParticipantId]

export type Assignment = {
  giverId: ParticipantId
  recipientId: ParticipantId
}

export type Rng = () => number

export const MIN_PARTICIPANTS = 3

export type Feasibility =
  | { feasible: true }
  | { feasible: false; reason: "too_few_participants" }
  | {
      feasible: false
      reason: "over_constrained"
      /** More Participants than there are Recipients available to all of them combined. */
      participantIds: ParticipantId[]
      /** The only Recipients any of `participantIds` may be assigned. */
      sharedRecipientIds: ParticipantId[]
    }

export function exclusionKey(a: ParticipantId, b: ParticipantId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function isExcluded(
  exclusionKeys: ReadonlySet<string>,
  a: ParticipantId,
  b: ParticipantId,
): boolean {
  return exclusionKeys.has(exclusionKey(a, b))
}

export function toExclusionKeys(exclusions: Iterable<Exclusion>): Set<string> {
  const keys = new Set<string>()
  for (const [a, b] of exclusions) keys.add(exclusionKey(a, b))
  return keys
}

export function allowedRecipients(
  participantIds: readonly ParticipantId[],
  exclusions: Iterable<Exclusion>,
): Map<ParticipantId, ParticipantId[]> {
  const keys = toExclusionKeys(exclusions)
  const allowed = new Map<ParticipantId, ParticipantId[]>()
  for (const giver of participantIds) {
    allowed.set(
      giver,
      participantIds.filter((r) => r !== giver && !isExcluded(keys, giver, r)),
    )
  }
  return allowed
}

type MatchFailure = {
  giverId: ParticipantId
  visitedRecipients: Set<ParticipantId>
  giverOfRecipient: Map<ParticipantId, ParticipantId>
}

type MatchResult =
  | { ok: true; giverOfRecipient: Map<ParticipantId, ParticipantId> }
  | ({ ok: false } & MatchFailure)

/** Kuhn's augmenting-path algorithm for a perfect Giver→Recipient matching. */
function findPerfectMatching(
  givers: readonly ParticipantId[],
  candidates: ReadonlyMap<ParticipantId, readonly ParticipantId[]>,
): MatchResult {
  const giverOfRecipient = new Map<ParticipantId, ParticipantId>()

  const tryAssign = (giver: ParticipantId, visited: Set<ParticipantId>) => {
    for (const recipient of candidates.get(giver) ?? []) {
      if (visited.has(recipient)) continue
      visited.add(recipient)
      const current = giverOfRecipient.get(recipient)
      if (current === undefined || tryAssign(current, visited)) {
        giverOfRecipient.set(recipient, giver)
        return true
      }
    }
    return false
  }

  for (const giver of givers) {
    const visited = new Set<ParticipantId>()
    if (!tryAssign(giver, visited)) {
      return { ok: false, giverId: giver, visitedRecipients: visited, giverOfRecipient }
    }
  }
  return { ok: true, giverOfRecipient }
}

export function checkFeasibility(
  participantIds: readonly ParticipantId[],
  exclusions: Iterable<Exclusion>,
): Feasibility {
  if (participantIds.length < MIN_PARTICIPANTS) {
    return { feasible: false, reason: "too_few_participants" }
  }
  const result = findPerfectMatching(
    participantIds,
    allowedRecipients(participantIds, exclusions),
  )
  if (result.ok) return { feasible: true }

  // A failed augmentation explores every Recipient reachable from the stuck Giver,
  // so those Givers share exactly the visited Recipients, and there is one Giver too many.
  const sharedRecipientIds = [...result.visitedRecipients]
  const participantSet = new Set([result.giverId])
  for (const r of sharedRecipientIds) {
    const giver = result.giverOfRecipient.get(r)
    if (giver !== undefined) participantSet.add(giver)
  }
  return {
    feasible: false,
    reason: "over_constrained",
    participantIds: [...participantSet],
    sharedRecipientIds,
  }
}

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Returns `null` when the Event is not Feasible. */
export function draw(
  participantIds: readonly ParticipantId[],
  exclusions: Iterable<Exclusion>,
  rng: Rng = Math.random,
): Assignment[] | null {
  if (participantIds.length < MIN_PARTICIPANTS) return null
  const allowed = allowedRecipients(participantIds, exclusions)
  const candidates = new Map<ParticipantId, ParticipantId[]>()
  for (const [giver, recipients] of allowed) {
    candidates.set(giver, shuffled(recipients, rng))
  }
  const result = findPerfectMatching(shuffled(participantIds, rng), candidates)
  if (!result.ok) return null
  return [...result.giverOfRecipient].map(([recipientId, giverId]) => ({
    giverId,
    recipientId,
  }))
}

export type SpliceJoinResult =
  | { ok: true; removed: Assignment; added: [Assignment, Assignment] }
  | { ok: false; reason: "no_compatible_assignment" }

/** Late Join: turns one existing `A→B` into `A→newcomer→B`, preferring a Giver who has not Viewed. */
export function spliceJoin(
  assignments: readonly Assignment[],
  newcomerId: ParticipantId,
  exclusions: Iterable<Exclusion>,
  viewedIds: ReadonlySet<ParticipantId>,
  rng: Rng = Math.random,
): SpliceJoinResult {
  const keys = toExclusionKeys(exclusions)
  const compatible = assignments.filter(
    (a) =>
      !isExcluded(keys, a.giverId, newcomerId) &&
      !isExcluded(keys, newcomerId, a.recipientId),
  )
  if (compatible.length === 0) return { ok: false, reason: "no_compatible_assignment" }

  const notViewed = compatible.filter((a) => !viewedIds.has(a.giverId))
  const pool = notViewed.length > 0 ? notViewed : compatible
  const removed = pool[Math.floor(rng() * pool.length)]
  return {
    ok: true,
    removed,
    added: [
      { giverId: removed.giverId, recipientId: newcomerId },
      { giverId: newcomerId, recipientId: removed.recipientId },
    ],
  }
}

export type SpliceWithdrawResult =
  | { ok: true; removed: [Assignment, Assignment]; added: Assignment }
  | {
      ok: false
      reason: "too_few_participants" | "two_person_circle" | "excluded"
    }

/** Withdrawal: turns `A→leaving→B` into `A→B`. */
export function spliceWithdraw(
  assignments: readonly Assignment[],
  leavingId: ParticipantId,
  exclusions: Iterable<Exclusion>,
): SpliceWithdrawResult {
  if (assignments.length - 1 < MIN_PARTICIPANTS) {
    return { ok: false, reason: "too_few_participants" }
  }
  const into = assignments.find((a) => a.recipientId === leavingId)
  const outOf = assignments.find((a) => a.giverId === leavingId)
  if (!into || !outOf) throw new Error(`Participant ${leavingId} has no Assignment`)

  if (into.giverId === outOf.recipientId) return { ok: false, reason: "two_person_circle" }
  if (isExcluded(toExclusionKeys(exclusions), into.giverId, outOf.recipientId)) {
    return { ok: false, reason: "excluded" }
  }
  return {
    ok: true,
    removed: [into, outOf],
    added: { giverId: into.giverId, recipientId: outOf.recipientId },
  }
}
