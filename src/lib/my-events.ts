const STORAGE_KEY = "amigo-secreto:my-events"

export type MyEvent = {
  eventId: string
  name: string
  adminToken: string
  savedAt: string
}

export function listMyEvents(): MyEvent[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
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
