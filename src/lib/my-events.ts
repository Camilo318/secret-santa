const STORAGE_KEY = "secret-claus:my-events"
const LEGACY_STORAGE_KEY = "amigo-secreto:my-events"

export type MyEvent = {
  eventId: string
  name: string
  adminToken: string
  savedAt: string
}

export function listMyEvents(): MyEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY)
    const parsed: unknown = JSON.parse(raw ?? "[]")
    return Array.isArray(parsed) ? (parsed as MyEvent[]) : []
  } catch {
    return []
  }
}

function write(events: MyEvent[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(events))
}

export function saveMyEvent(event: Omit<MyEvent, "savedAt">) {
  const others = listMyEvents().filter((e) => e.eventId !== event.eventId)
  write([{ ...event, savedAt: new Date().toISOString() }, ...others])
}

export function forgetMyEvent(eventId: string) {
  write(listMyEvents().filter((e) => e.eventId !== eventId))
}

export function adminTokenFor(eventId: string): string | undefined {
  return listMyEvents().find((e) => e.eventId === eventId)?.adminToken
}
