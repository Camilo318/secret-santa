const STORAGE_KEY = "amigo-secreto:participant-links"

type Links = Record<string, string>

function read(): Links {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")
    return parsed && typeof parsed === "object" ? (parsed as Links) : {}
  } catch {
    return {}
  }
}

/** Remembers the Participant Link per Event so `/p/:eventId` keeps working after the fragment is stripped. */
export function saveParticipantLink(eventId: string, token: string) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...read(), [eventId]: token }))
}

export function participantLinkFor(eventId: string): string | undefined {
  return read()[eventId]
}
