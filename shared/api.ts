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
