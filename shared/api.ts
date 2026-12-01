import type { ParticipantId } from "./draw"

export type EventStatus = "draft" | "drawn"

export type EventView = {
  id: string
  name: string
  date: string | null
  budget: string | null
  notes: string | null
  organizerEmail: string
  status: EventStatus
  drawnAt: string | null
}

export type EventDetailsInput = {
  name: string
  date: string | null
  budget: string | null
  notes: string | null
}

export type CreateEventInput = EventDetailsInput & { organizerEmail: string }

export type CreateEventResponse = {
  eventId: string
  adminToken: string
  adminLinkDelivery: "sent" | "failed"
}

export type DeliveryStatus = "queued" | "sent" | "bounced" | "failed"

export type ParticipantView = {
  id: ParticipantId
  name: string
  email: string
  /** Status of the most recent email sent to this Participant. */
  lastDelivery: DeliveryStatus | null
  /** Whether they have seen their Assignment. Never says what it is. */
  viewed: boolean
}

/** Everything the Organizer sees. Never contains Assignments or Wishlists. */
export type AdminEventView = {
  event: EventView
  participants: ParticipantView[]
  exclusions: [ParticipantId, ParticipantId][]
}

export type AddParticipantInput = {
  name: string
  email: string
  excludedIds: ParticipantId[]
}

export type UpdateParticipantInput = {
  name?: string
  email?: string
}

export const WISHLIST_MAX_LENGTH = 2000

/** What a Participant sees on their own page. */
export type ParticipantPageView = {
  event: Omit<EventView, "organizerEmail">
  me: { name: string; wishlist: string }
  /** Their Recipient, only once the Event is Drawn. */
  recipient: { name: string; wishlist: string } | null
  viewedAt: string | null
}

export type WishlistInput = { wishlist: string }

export type ApiErrorCode =
  | "unauthorized"
  | "duplicate_name"
  | "duplicate_email"
  | "unknown_participant"
  | "event_drawn"
  | "not_feasible"
