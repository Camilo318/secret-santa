import { and, asc, eq, isNotNull, ne, or, sql } from "drizzle-orm"
import type {
  AdminEventView,
  ApiErrorCode,
  EventView,
  ParticipantPageView,
  ParticipantView,
  PublicEventView,
} from "../shared/api"
import { exclusionKey, type Assignment, type ParticipantId } from "../shared/draw"
import { emailKey, nameKey } from "../shared/participants"
import type { Db } from "./db"
import { assignments, emailDeliveries, events, exclusions, participants } from "./db/schema"

export type EventRow = typeof events.$inferSelect
export type ParticipantRow = typeof participants.$inferSelect
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0]

export function toEventView(event: EventRow): EventView {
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

export function toPublicEventView(event: EventRow): PublicEventView {
  const { organizerEmail: _, ...view } = toEventView(event)
  return view
}

export function loadAdminView(
  db: Db,
  eventId: string,
  joinTokenOf: (event: EventRow) => string,
): AdminEventView {
  const event = db.select().from(events).where(eq(events.id, eventId)).get()
  if (!event) throw new Error(`Event ${eventId} not found`)

  const people = db
    .select({
      id: participants.id,
      name: participants.name,
      email: participants.email,
      viewedAt: participants.viewedAt,
      selfRegistered: participants.selfRegistered,
    })
    .from(participants)
    .where(eq(participants.eventId, eventId))
    .orderBy(asc(participants.createdAt), sql`rowid`)
    .all()

  const lastDelivery = new Map<string, ParticipantView["lastDelivery"]>()
  const deliveries = db
    .select({
      participantId: emailDeliveries.participantId,
      kind: emailDeliveries.kind,
      status: emailDeliveries.status,
    })
    .from(emailDeliveries)
    .where(and(eq(emailDeliveries.eventId, eventId), isNotNull(emailDeliveries.participantId)))
    .orderBy(asc(emailDeliveries.createdAt), sql`rowid`)
    .all()
  for (const { participantId, kind, status } of deliveries) {
    lastDelivery.set(participantId!, { kind, status })
  }

  return {
    event: toEventView(event),
    participants: people.map(({ viewedAt, ...p }) => ({
      ...p,
      lastDelivery: lastDelivery.get(p.id) ?? null,
      viewed: viewedAt !== null,
    })),
    exclusions: exclusionsOf(db, eventId),
    joinToken: event.status === "draft" ? joinTokenOf(event) : null,
  }
}

export function assignmentsOf(db: Db, eventId: string): Assignment[] {
  return db
    .select({ giverId: assignments.giverId, recipientId: assignments.recipientId })
    .from(assignments)
    .where(eq(assignments.eventId, eventId))
    .all()
}

export function participantsOf(db: Db, eventId: string): ParticipantRow[] {
  return db.select().from(participants).where(eq(participants.eventId, eventId)).all()
}

export function findParticipantByEmail(db: Db, eventId: string, email: string) {
  return db
    .select()
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.emailKey, emailKey(email))))
    .get()
}

export function exclusionsOf(db: Db, eventId: string): [ParticipantId, ParticipantId][] {
  return db
    .select({ a: exclusions.participantAId, b: exclusions.participantBId })
    .from(exclusions)
    .where(eq(exclusions.eventId, eventId))
    .all()
    .map(({ a, b }) => [a, b])
}

export function loadParticipantView(
  db: Db,
  event: EventRow,
  me: ParticipantRow,
): ParticipantPageView {
  const recipient =
    event.status === "drawn"
      ? db
          .select({ name: participants.name, wishlist: participants.wishlist })
          .from(assignments)
          .innerJoin(participants, eq(participants.id, assignments.recipientId))
          .where(and(eq(assignments.eventId, event.id), eq(assignments.giverId, me.id)))
          .get() ?? null
      : null
  const people = db
    .select({ id: participants.id, name: participants.name })
    .from(participants)
    .where(eq(participants.eventId, event.id))
    .orderBy(asc(participants.createdAt), sql`rowid`)
    .all()

  return {
    event: toPublicEventView(event),
    me: { name: me.name, wishlist: me.wishlist },
    participants: people,
    exclusions: exclusionsOf(db, event.id),
    recipient,
    viewedAt: me.viewedAt?.toISOString() ?? null,
  }
}

export function findParticipant(db: Db, eventId: string, participantId: string) {
  return db
    .select()
    .from(participants)
    .where(and(eq(participants.eventId, eventId), eq(participants.id, participantId)))
    .get()
}

export function participantIdsOf(db: Db, eventId: string): Set<ParticipantId> {
  const rows = db
    .select({ id: participants.id })
    .from(participants)
    .where(eq(participants.eventId, eventId))
    .all()
  return new Set(rows.map((r) => r.id))
}

export function findDuplicate(
  db: Db,
  eventId: string,
  candidate: { name?: string; email?: string },
  exceptParticipantId?: string,
): Extract<ApiErrorCode, "duplicate_name" | "duplicate_email"> | null {
  const others = and(
    eq(participants.eventId, eventId),
    exceptParticipantId ? ne(participants.id, exceptParticipantId) : undefined,
  )
  const clash = (column: typeof participants.nameKey | typeof participants.emailKey, key: string) =>
    db.select({ id: participants.id }).from(participants).where(and(others, eq(column, key))).get()

  if (candidate.name !== undefined && clash(participants.nameKey, nameKey(candidate.name))) {
    return "duplicate_name"
  }
  if (candidate.email !== undefined && clash(participants.emailKey, emailKey(candidate.email))) {
    return "duplicate_email"
  }
  return null
}

/** Makes `excludedIds` exactly the set of Participants `participantId` can't be paired with. */
export function replaceExclusions(
  tx: Tx,
  eventId: string,
  participantId: ParticipantId,
  excludedIds: readonly ParticipantId[],
) {
  tx.delete(exclusions)
    .where(
      and(
        eq(exclusions.eventId, eventId),
        or(
          eq(exclusions.participantAId, participantId),
          eq(exclusions.participantBId, participantId),
        ),
      ),
    )
    .run()

  const unique = new Map<string, [ParticipantId, ParticipantId]>()
  for (const other of excludedIds) {
    const [a, b] = participantId < other ? [participantId, other] : [other, participantId]
    unique.set(exclusionKey(a, b), [a, b])
  }
  if (unique.size === 0) return
  tx.insert(exclusions)
    .values([...unique.values()].map(([a, b]) => ({ eventId, participantAId: a, participantBId: b })))
    .run()
}
