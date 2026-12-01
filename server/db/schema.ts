import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import type { DeliveryKind, DeliveryStatus } from "../../shared/api"

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" })

const createdAt = () =>
  timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date())

export const events = sqliteTable("events", {
  id: id(),
  name: text("name").notNull(),
  date: text("date"),
  budget: text("budget"),
  notes: text("notes"),
  organizerEmail: text("organizer_email").notNull(),
  adminTokenHash: text("admin_token_hash").notNull().unique(),
  joinVersion: integer("join_version").notNull().default(0),
  status: text("status", { enum: ["draft", "drawn"] })
    .notNull()
    .default("draft"),
  drawnAt: timestamp("drawn_at"),
  createdAt: createdAt(),
})

export const participants = sqliteTable(
  "participants",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    email: text("email").notNull(),
    emailKey: text("email_key").notNull(),
    linkTokenHash: text("link_token_hash").notNull().unique(),
    linkVersion: integer("link_version").notNull().default(0),
    selfRegistered: integer("self_registered", { mode: "boolean" }).notNull().default(false),
    wishlist: text("wishlist").notNull().default(""),
    wishlistUpdatedAt: timestamp("wishlist_updated_at"),
    viewedAt: timestamp("viewed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("participants_event_name").on(t.eventId, t.nameKey),
    uniqueIndex("participants_event_email").on(t.eventId, t.emailKey),
  ],
)

export const exclusions = sqliteTable(
  "exclusions",
  {
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    participantAId: text("participant_a_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    participantBId: text("participant_b_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.participantAId, t.participantBId] }),
    check("exclusions_canonical_order", sql`${t.participantAId} < ${t.participantBId}`),
  ],
)

export const assignments = sqliteTable(
  "assignments",
  {
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    giverId: text("giver_id")
      .notNull()
      .references(() => participants.id),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => participants.id),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.giverId] }),
    uniqueIndex("assignments_event_recipient").on(t.eventId, t.recipientId),
    check("assignments_not_self", sql`${t.giverId} <> ${t.recipientId}`),
  ],
)

const DELIVERY_KINDS = [
  "admin_link",
  "invitation",
  "result_notice",
  "link_resend",
  "assignment_changed",
  "reset_notice",
] as const satisfies readonly DeliveryKind[]

const DELIVERY_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
] as const satisfies readonly DeliveryStatus[]

export const emailDeliveries = sqliteTable(
  "email_deliveries",
  {
    id: id(),
    eventId: text("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    participantId: text("participant_id").references(() => participants.id, {
      onDelete: "cascade",
    }),
    toEmail: text("to_email").notNull(),
    kind: text("kind", { enum: DELIVERY_KINDS }).notNull(),
    providerMessageId: text("provider_message_id"),
    status: text("status", { enum: DELIVERY_STATUSES })
      .notNull()
      .default("queued"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("email_deliveries_participant").on(t.participantId, t.createdAt)],
)
