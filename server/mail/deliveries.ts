import { eq } from "drizzle-orm"
import type { Db } from "../db"
import { emailDeliveries } from "../db/schema"
import type { EmailMessage, Mailer } from "./mailer"

type DeliveryKind = (typeof emailDeliveries.$inferInsert)["kind"]

/** Records the delivery, then sends it; a send failure is recorded, never thrown. */
export async function deliver(
  db: Db,
  mailer: Mailer,
  delivery: { eventId: string; participantId: string | null; kind: DeliveryKind },
  message: EmailMessage,
): Promise<"sent" | "failed"> {
  const [row] = db
    .insert(emailDeliveries)
    .values({ ...delivery, toEmail: message.to })
    .returning({ id: emailDeliveries.id })
    .all()

  try {
    const { providerMessageId } = await mailer.send(message)
    db.update(emailDeliveries)
      .set({ status: "sent", providerMessageId, updatedAt: new Date() })
      .where(eq(emailDeliveries.id, row.id))
      .run()
    return "sent"
  } catch (error) {
    console.error(`Email ${delivery.kind} to ${message.to} failed`, error)
    db.update(emailDeliveries)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(emailDeliveries.id, row.id))
      .run()
    return "failed"
  }
}
