# Secret Santa — Data Model and Build Plan

Terminology follows [CONTEXT.md](../CONTEXT.md). Decisions with lasting trade-offs live in [docs/adr](./adr).

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | Vite + React + TypeScript, React Router, TanStack Query, Tailwind, shadcn/ui |
| API | Hono (Node), zod validation |
| Database | SQLite via Drizzle ORM + drizzle-kit migrations |
| Email | `Mailer` interface — Resend in production, Mailpit (SMTP) in development |
| Tests | Vitest |

Single package, three source roots:

```
src/      React SPA (shadcn/ui, base-nova style on Base UI)
server/   Hono app, Drizzle schema, mailer
shared/   pure domain logic, imported by both (web via the @shared alias)
```

`npm run dev` starts Vite on :5173 and the API on :8787; Vite proxies `/api`. UI copy is Spanish only.

## Data model (Drizzle, SQLite)

All ids are random text ids. Only the SHA-256 hash of a secret token is stored; the raw token exists only in emails. Admin Link tokens are 32 random bytes (base64url). Participant Link tokens are derived from `LINK_SECRET` so every email can carry the same link ([ADR 0002](./adr/0002-derived-participant-links.md)).

**events**
- `id`, `name` (required), `date`, `budget`, `notes` (optional, display only)
- `organizerEmail` (required)
- `adminTokenHash` (unique)
- `status`: `draft` | `drawn`
- `drawnAt`, `createdAt`

**participants**
- `id`, `eventId` → events (cascade delete)
- `name`, `nameKey` (lowercased, trimmed) — unique per `(eventId, nameKey)`
- `email`, `emailKey` (lowercased) — unique per `(eventId, emailKey)`
- `linkTokenHash` (unique), `linkVersion` — the version is bumped when the email changes, which replaces the link
- `wishlist` (text), `wishlistUpdatedAt`
- `viewedAt` — set the first time the Participant sees their Assignment
- `createdAt`

**exclusions** — one row per unordered pair
- `eventId`, `participantAId`, `participantBId` → participants (cascade delete)
- primary key `(eventId, participantAId, participantBId)`
- check `participantAId < participantBId` (canonical order makes the pair unique regardless of direction)

**assignments**
- `eventId`, `giverId`, `recipientId` → participants
- unique `(eventId, giverId)`, unique `(eventId, recipientId)`
- check `giverId <> recipientId`

**email_deliveries** — source of Delivery Status and of resend rate limiting
- `id`, `eventId`, `participantId` (null for the Admin Link email)
- `kind`: `admin_link` | `invitation` | `result_notice` | `link_resend` | `assignment_changed` | `reset_notice`
- `providerMessageId`, `status`: `queued` | `sent` | `delivered` | `bounced` | `complained` | `failed`
- `createdAt`, `updatedAt`

Delivery Status shown to the Organizer is derived from the latest delivery for that Participant (its kind and status): a bounced, complained or failed email shows first, then `viewed` if `viewedAt` is set, then "<email> sent/delivered". `delivered`, `bounced` and `complained` only arrive through the Resend webhook; with Mailpit everything stays `sent`.

## Shared domain logic (`shared/`)

Pure functions, no I/O, fully unit tested. The browser uses them for live feedback; the server re-runs them as the authority.

- `allowedPairs(participants, exclusions)` — symmetric allowed-matrix, diagonal always false.
- `checkFeasibility(...)` → `{ feasible, blockedParticipants }`
  - Bipartite perfect matching (Givers × Recipients) using augmenting paths; group sizes are small, so this is instant.
  - `blockedParticipants`: anyone with zero allowed partners, for targeted UI hints. When infeasible with no blocked person (the "everyone can only give to Dana" case), report the smallest group that is over-constrained (Hall violation set from the failed augmentation).
- `draw(..., rng)` → `Assignment[]`
  - Same matching algorithm with Givers and each candidate list shuffled by `rng`. Random but not exactly uniform (accepted).
- `spliceJoin(assignments, newcomer, exclusions, viewed)` → the Assignment `A→B` to turn into `A→N→B`, preferring Givers not yet Viewed; `null` if none is allowed.
- `spliceWithdraw(assignments, leaving, exclusions)` → `A→X→B` becomes `A→B`; `null` if A and B are excluded (or A = B, which happens when X was in a two-person circle).
- The minimum of 3 Participants is enforced by `checkFeasibility`, `draw` and `spliceWithdraw`. Unique names and emails are enforced by the database and the API (milestone 5).

Key tests: the "each row has an option but no solution exists" case, every draw respects Exclusions and is a valid permutation, splices touch exactly one Assignment, withdrawal from a two-person circle requires a Reset.

## API (Hono)

Auth is by bearer token: Admin Link token for Organizer routes, Participant Link token for Participant routes. Tokens are looked up by hash.

**Public**
- `POST /api/events` — create Event, email the Admin Link, return `{ eventId, adminToken }` once (stored in localStorage "my events").
- `GET /api/join/:eventId` (`Authorization: Bearer <joinToken>`) — Event details for the join page.
- `POST /api/join/:eventId` `{ name, email }` — self-registration; `{ result: "registered" | "already_registered" }`.
- `POST /api/join/:eventId/resend` `{ email }` — lost link: re-sends that Participant's link, before or after the Draw; `{ found: false }` if the email is not in the Event. Rate limited per Event and 3 per hour per Participant (shared with re-sends from the join form).
- `POST /api/webhooks/resend` — Svix-signed (`RESEND_WEBHOOK_SECRET`, 5-minute tolerance; 404 when unset). Maps `email.delivered` / `bounced` / `suppressed` / `complained` / `failed` onto the delivery with that `providerMessageId`; a late `delivered` never overwrites a bounce.

**Organizer** (`Authorization: Bearer <adminToken>`)
- `GET /api/admin/events/:id` — event, Participants (name, email, Delivery Status), Exclusions, feasibility. Never Assignments or Wishlists.
- `PATCH /api/admin/events/:id` — edit event details.
- `DELETE /api/admin/events/:id` — delete everything.
- `POST /api/admin/events/:id/participants` `{ name, email, excludedIds[] }` — Draft: insert + Invitation. Drawn: Late Join — insert with its Exclusions, Splice, send Invitation and Result Notice; `409` with "Reset required" if no Splice is possible.
- `PATCH /api/admin/events/:id/participants/:pid` — rename, or change email (rotates link token, resends Invitation and Result Notice if Drawn).
- `DELETE /api/admin/events/:id/participants/:pid` — Draft: delete. Drawn: Withdrawal via reverse Splice, `409` if not possible.
- `PUT /api/admin/events/:id/participants/:pid/exclusions` `{ excludedIds[] }` — replace that Participant's Exclusions (Draft only).
- `POST /api/admin/events/:id/participants/:pid/resend` — re-sends the Invitation (Draft) or the Result Notice (Drawn) with the same link; 5 per hour per Participant.
- `POST /api/admin/events/:id/draw` — server re-validates, draws, saves Assignments in one transaction, sets `drawn`, queues Result Notices.
- `POST /api/admin/events/:id/reset` — delete Assignments, back to `draft`. Response includes how many Participants had Viewed (UI warns before calling).

**Participant** (`Authorization: Bearer <linkToken>`)
- `GET /api/me` — event details, own name and Wishlist; if Drawn: Recipient's name and Wishlist, and sets `viewedAt` on first view (returned so the page can show "first viewed at…").
- `PUT /api/me/wishlist` — edit own Wishlist.

## Frontend routes

- `/` — "my events" from localStorage + create button.
- `/new` — create Event form.
- `/admin/:eventId#<token>` — token read from the URL fragment (never sent in server logs), then kept in localStorage.
  - Participant list with "Can't be paired with…" multi-select (shadcn Command + Popover).
  - Toggleable Exclusion grid (rows Givers, columns Recipients, green/red, greyed diagonal, clicking toggles both mirrored cells).
  - Feasibility banner, live from `shared/`.
  - Draw button, Reset (with Viewed warning), Delivery Status badges, resend action.
- `/p#<token>` — Participant page; once loaded, the token is kept in localStorage and the URL becomes `/p/:eventId`: Wishlist editor; before Draw "the draw hasn't happened yet"; after Draw the Recipient and their Wishlist.
- `/e/:eventId/unirse#<joinToken>` — join form (Draft) and, always, "¿Perdiste tu enlace?": enter email to get the link again. After the Draw the Join Link only serves this.

## Email

`Mailer.send({ to, kind, data })` with templates for Admin Link, Invitation, Result Notice and link resend. A Result Notice never names the Recipient. `MAILER=smtp` (the default) in development, pointing at Mailpit (`brew install mailpit`; started by `npm run dev`, inbox at http://localhost:8025), `MAILER=resend` in production with a verified sender domain. Email is sent after the database transaction commits.

## Build milestones

1. ✅ **Scaffold** — Vite + React + TS + Tailwind + shadcn/ui, Hono server, Drizzle + SQLite, Vitest, one `dev` script running web, API and Mailpit.
2. ✅ **Domain core** — `shared/draw.ts` functions and their tests (feasibility, draw, splices).
3. ✅ **Schema** — Drizzle tables and first migration.
4. ✅ **Create Event + Admin access** — create flow, Admin Link email via Mailpit, admin token auth, edit and delete.
5. ✅ **Participants and Exclusions** — list editor, grid view, live feasibility, Invitations. While Drawn, adding, removing, Exclusion edits and email changes return `409 event_drawn` until milestone 7.
6. ✅ **Draw and Participant page** — draw endpoint, Result Notices, `/p` page, Wishlist, Viewed.
6.5. ✅ **Join Link** — Organizer shares an open link (`/e/:eventId/unirse#<token>`); anyone with it registers with name and email and gets the usual Invitation. No approval; registering with an email already in the Event re-sends that Participant's link; the Draw closes the link; "Cambiar enlace" replaces it; at most `MAX_PARTICIPANTS` (100) per Event and a light per-Event rate limit. Self-registered Participants are tagged for the Organizer, who still sets all Exclusions.
7. ✅ **After the Draw** — Late Join, Withdrawal, Reset, email change with link rotation.
8. ✅ **Delivery** — Delivery Status, Resend webhook for bounces, lost-link page with rate limit. Sending through Resend verified live; the webhook gets its live check once deployed (milestone 9).
9. **Production readiness** — deploy on Fly.io with the SQLite file on a volume ([ADR 0003](./adr/0003-deploy-on-fly-with-sqlite.md)); domain bought at Cloudflare Registrar and verified in Resend (sending from a `mail.` subdomain); Litestream backups to Cloudflare R2; the API serves the built frontend; production settings (`NODE_ENV=production`, `LINK_SECRET`, `APP_URL`, `MAIL_FROM`); Resend webhook pointed at the real URL and checked live.

## Open items

- Domain name: not chosen yet.
