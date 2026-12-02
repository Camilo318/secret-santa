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

/** `sent` means the provider accepted it; `delivered`, `bounced` and `complained` come from its webhook. */
export type DeliveryStatus = "queued" | "sent" | "delivered" | "bounced" | "complained" | "failed"

export type DeliveryKind =
  | "admin_link"
  | "invitation"
  | "result_notice"
  | "link_resend"
  | "assignment_changed"
  | "reset_notice"

export type ParticipantView = {
  id: ParticipantId
  name: string
  email: string
  /** The most recent email sent to this Participant. */
  lastDelivery: { kind: DeliveryKind; status: DeliveryStatus } | null
  /** Whether they have seen their Assignment. Never says what it is. */
  viewed: boolean
  /** Joined through the Join Link rather than being added by the Organizer. */
  selfRegistered: boolean
}

/** Everything the Organizer sees. Never contains Assignments or Wishlists. */
export type AdminEventView = {
  event: EventView
  participants: ParticipantView[]
  exclusions: [ParticipantId, ParticipantId][]
  /** Token of the Join Link; null once the Draw has closed it. */
  joinToken: string | null
}

export type PublicEventView = Omit<EventView, "organizerEmail">

/** What someone holding the Join Link sees before registering. */
export type JoinPageView = { event: PublicEventView }

export type JoinInput = { name: string; email: string }

/** `found: false` when no Participant of the Event has that email. */
export type LostLinkResponse = { found: boolean }

export type JoinResponse = {
  /** `already_registered`: that email was in the Event, so its Participant Link was emailed again. */
  result: "registered" | "already_registered"
  delivery: "sent" | "failed"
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

/** What a Participant sees on their own page. Names and Exclusions only — never emails or other Wishlists. */
export type ParticipantPageView = {
  event: PublicEventView
  me: { name: string; wishlist: string }
  participants: { id: ParticipantId; name: string }[]
  exclusions: [ParticipantId, ParticipantId][]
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
  | "event_full"
  | "rate_limited"
  /** A Late Join or Withdrawal would have to change more than one Assignment. Never says why. */
  | "reset_required"
  | "event_not_drawn"
