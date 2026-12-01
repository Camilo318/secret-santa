import { createHmac, timingSafeEqual } from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"
import type { DeliveryStatus } from "../../shared/api"
import type { Db } from "../db"
import { emailDeliveries } from "../db/schema"

const TOLERANCE_SECONDS = 5 * 60

type SvixHeaders = { id?: string; timestamp?: string; signature?: string }

/** Resend signs webhooks the Svix way: HMAC-SHA256 of `id.timestamp.body`, keyed by the base64 part of `whsec_…`. */
export function verifyResendWebhook(
  secret: string,
  headers: SvixHeaders,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  const { id, timestamp, signature } = headers
  if (!id || !timestamp || !signature) return false
  if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) return false

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64")
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest()
  return signature.split(" ").some((entry) => {
    const [version, value] = entry.split(",")
    if (version !== "v1" || !value) return false
    const given = Buffer.from(value, "base64")
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

const STATUS_BY_EVENT: Record<string, DeliveryStatus> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  // Resend suppresses addresses that bounced or complained before; for the Organizer it did not arrive.
  "email.suppressed": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
}

/** Applies one webhook event; events arrive out of order, so a good status never hides a bad one. */
export function applyResendEvent(db: Db, event: { type?: string; data?: { email_id?: string } }) {
  const status = event.type ? STATUS_BY_EVENT[event.type] : undefined
  const providerMessageId = event.data?.email_id
  if (!status || !providerMessageId) return

  db.update(emailDeliveries)
    .set({ status, updatedAt: new Date() })
    .where(
      and(
        eq(emailDeliveries.providerMessageId, providerMessageId),
        status === "delivered" ? inArray(emailDeliveries.status, ["queued", "sent"]) : undefined,
      ),
    )
    .run()
}
