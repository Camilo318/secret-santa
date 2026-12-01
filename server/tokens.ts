import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url")
  return { token, hash: hashToken(token) }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/**
 * Participant Links are derived rather than random so every email can carry the same link
 * without the database ever holding it. Bumping `version` replaces the link.
 */
export function participantLinkToken(secret: string, participantId: string, version: number) {
  const token = createHmac("sha256", secret)
    .update(`participant-link:${participantId}:${version}`)
    .digest("base64url")
  return { token, hash: hashToken(token) }
}

/** Join Links are derived the same way so the Organizer can copy the link again at any time. */
export function joinLinkToken(secret: string, eventId: string, version: number): string {
  return createHmac("sha256", secret).update(`join-link:${eventId}:${version}`).digest("base64url")
}

export function tokensMatch(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
