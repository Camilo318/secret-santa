# Participant Links are derived from a server secret

A Participant Link token is `HMAC-SHA256(LINK_SECRET, participantId + linkVersion)`, not a random value. The Invitation, the Result Notice and any later resend must all carry the same link, but the database stores only a hash of each token, so the server could not otherwise email a link it had already sent. Deriving the token lets the server rebuild the same link whenever it needs to send one, while a copy of the database alone still reveals no working links.

Rejected alternatives: issuing a new link with every email (it would break the Invitation link people already saved), and storing tokens encrypted (more key handling for the same result).

## Consequences

- `LINK_SECRET` is required in production. Changing it invalidates every Participant Link already emailed.
- Replacing a link (when the email changes) means bumping `participants.link_version`; the old link stops working immediately.
- Admin Links stay random: they are emailed only once, when the Event is created.
- Join Links use the same scheme (`eventId + joinVersion`), because the Organizer must be able to copy the link again at any time. "Cambiar enlace" bumps `events.join_version`.
