import { createHash, createHmac, randomBytes } from "node:crypto"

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
