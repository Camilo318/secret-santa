# Deploy on Fly.io with the SQLite file on a volume

The app runs on Fly.io as one always-on Node server, the same `server/index.ts` used in development, with the SQLite database file on a Fly volume. SQLite is a file the API reads and writes directly, so wherever the API runs needs a disk that keeps the file across requests, restarts and deploys, and exactly one server owning that file. Fly provides both, so the database code stays as it is; deploying only adds packaging (a Dockerfile and Fly config).

Rejected alternative: Vercel or Netlify. They run serverless functions: each request may start a fresh, short-lived copy of the code on any machine, anything written to its disk is lost when the copy ends, and several copies run in parallel. A database file cannot live there. Using them would mean moving to a hosted database reached over the network (for example Turso), which rewrites the data layer: every query becomes asynchronous, transactions change, and the in-memory rate limits must move into the database because each copy has its own memory. Their free tiers and automatic scaling are not worth that for an app sized for family and office groups.

## Consequences

- Exactly one Fly machine; never scale to more than one, or two servers would write the same file.
- The in-memory rate limits stay valid, since one process serves every request. A restart resets them, which is acceptable.
- The volume is the only copy of the data, so backups are our job: Litestream streams the database continuously to a Cloudflare R2 bucket.
- The API also serves the built frontend, so production is a single service and needs no CORS.
- Costs roughly USD 3–5 per month.
- Moving to serverless later means revisiting this decision and doing the data-layer rewrite described above.
