import { createHmac, randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { LostLinkResponse } from "../shared/api"
import { emailDeliveries } from "./db/schema"
import { verifyResendWebhook } from "./mail/webhook"
import { setup } from "./test-helpers"

const secret = `whsec_${randomBytes(24).toString("base64")}`
const linkToken = (text: string) => text.match(/\/p#([\w-]+)/)?.[1]

function sign(body: string, { id = "msg_1", timestamp = Math.floor(Date.now() / 1000), key = secret } = {}) {
  const signature = createHmac("sha256", Buffer.from(key.replace(/^whsec_/, ""), "base64"))
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64")
  return { "svix-id": id, "svix-timestamp": String(timestamp), "svix-signature": `v1,${signature}` }
}

async function eventWithAna(options: Parameters<typeof setup>[0] = {}) {
  const ctx = setup({ ...options, env: { RESEND_WEBHOOK_SECRET: secret, ...options.env } })
  const org = await ctx.organizer()
  const ana = await org.add("Ana")
  const webhook = (type: string, emailId: string, headers?: Record<string, string>) => {
    const body = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: emailId } })
    return ctx.app.request("/api/webhooks/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(headers ?? sign(body)) },
      body,
    })
  }
  const anaDelivery = async () =>
    (await org.call("GET", "")).body.participants.find((p) => p.id === ana.id)!.lastDelivery
  const anaEmailId = ctx.db
    .select({ id: emailDeliveries.providerMessageId })
    .from(emailDeliveries)
    .where(eq(emailDeliveries.participantId, ana.id))
    .get()!.id!
  return { ...ctx, ...org, ana, webhook, anaDelivery, anaEmailId }
}

describe("webhook signatures", () => {
  const body = '{"type":"email.delivered"}'

  it("accepts Resend's signature, also among several", () => {
    const headers = sign(body)
    const parsed = { id: headers["svix-id"], timestamp: headers["svix-timestamp"] }
    expect(verifyResendWebhook(secret, { ...parsed, signature: headers["svix-signature"] }, body)).toBe(true)
    const several = `v1,bm9wZQ== ${headers["svix-signature"]}`
    expect(verifyResendWebhook(secret, { ...parsed, signature: several }, body)).toBe(true)
  })

  it("rejects a tampered body, another key, or a stale timestamp", () => {
    const check = (headers: Record<string, string>, payload = body) =>
      verifyResendWebhook(
        secret,
        { id: headers["svix-id"], timestamp: headers["svix-timestamp"], signature: headers["svix-signature"] },
        payload,
      )
    expect(check(sign(body), body + " ")).toBe(false)
    expect(check(sign(body, { key: `whsec_${randomBytes(24).toString("base64")}` }))).toBe(false)
    expect(check(sign(body, { timestamp: Math.floor(Date.now() / 1000) - 600 }))).toBe(false)
    expect(verifyResendWebhook(secret, {}, body)).toBe(false)
  })
})

describe("Delivery Status from the Resend webhook", () => {
  it("marks the email delivered", async () => {
    const { webhook, anaDelivery, anaEmailId } = await eventWithAna()
    expect(await anaDelivery()).toEqual({ kind: "invitation", status: "sent" })
    expect((await webhook("email.delivered", anaEmailId)).status).toBe(200)
    expect(await anaDelivery()).toEqual({ kind: "invitation", status: "delivered" })
  })

  it.each([
    ["email.bounced", "bounced"],
    ["email.suppressed", "bounced"],
    ["email.complained", "complained"],
    ["email.failed", "failed"],
  ])("records %s as %s, and a late delivered event does not hide it", async (type, status) => {
    const { webhook, anaDelivery, anaEmailId } = await eventWithAna()
    await webhook(type, anaEmailId)
    await webhook("email.delivered", anaEmailId)
    expect((await anaDelivery())?.status).toBe(status)
  })

  it("ignores other event types and unknown emails", async () => {
    const { webhook, anaDelivery, anaEmailId } = await eventWithAna()
    expect((await webhook("email.opened", anaEmailId)).status).toBe(200)
    expect((await webhook("email.bounced", "msg-unknown")).status).toBe(200)
    expect((await anaDelivery())?.status).toBe("sent")
  })

  it("rejects unsigned calls without touching anything", async () => {
    const { webhook, anaDelivery, anaEmailId } = await eventWithAna()
    const res = await webhook("email.bounced", anaEmailId, { "svix-id": "x", "svix-timestamp": "1", "svix-signature": "v1,x" })
    expect(res.status).toBe(400)
    expect((await anaDelivery())?.status).toBe("sent")
  })

  it("is off when no signing secret is configured", async () => {
    const { webhook, anaEmailId } = await eventWithAna({ env: { RESEND_WEBHOOK_SECRET: "" } })
    expect((await webhook("email.bounced", anaEmailId)).status).toBe(404)
  })
})

describe("the Organizer re-sending an email", () => {
  it("re-sends the Invitation in a Draft", async () => {
    const { call, ana, sent } = await eventWithAna()
    const res = await call("POST", `/participants/${ana.id}/resend`)
    expect(res.status).toBe(200)
    expect(sent).toHaveLength(3)
    expect(sent.at(-1)!.to).toBe("ana@example.com")
    expect(linkToken(sent.at(-1)!.text)).toBe(linkToken(sent[1].text))
    expect(res.body.participants[0].lastDelivery).toEqual({ kind: "invitation", status: "sent" })
  })

  it("sends the Result Notice once Drawn", async () => {
    const { call, add, ana, sent } = await eventWithAna()
    await add("Ben")
    await add("Carl")
    await call("POST", "/draw")
    const res = await call("POST", `/participants/${ana.id}/resend`)
    expect(res.body.participants.find((p) => p.id === ana.id)!.lastDelivery?.kind).toBe("result_notice")
    expect(sent.at(-1)!.to).toBe("ana@example.com")
  })

  it("is rate limited per Participant", async () => {
    const { call, ana } = await eventWithAna()
    for (let i = 0; i < 5; i++) expect((await call("POST", `/participants/${ana.id}/resend`)).status).toBe(200)
    expect(await call("POST", `/participants/${ana.id}/resend`)).toMatchObject({
      status: 429,
      body: { error: "rate_limited" },
    })
  })

  it("rejects an unknown Participant", async () => {
    const { call } = await eventWithAna()
    expect((await call("POST", "/participants/nope/resend")).status).toBe(404)
  })
})

describe("a lost Participant Link", () => {
  async function lostLink(options?: Parameters<typeof setup>[0]) {
    const ctx = await eventWithAna(options)
    const joinToken = (await ctx.call("GET", "")).body.joinToken!
    const ask = async (email: string, token = joinToken) => {
      const res = await ctx.request("POST", `/join/${ctx.eventId}/resend`, { email }, token)
      return { status: res.status, body: (await res.json()) as LostLinkResponse & { error?: string } }
    }
    return { ...ctx, joinToken, ask }
  }

  it("emails the same link again to a Participant of the Event", async () => {
    const { ask, sent } = await lostLink()
    expect(await ask(" ANA@example.com")).toEqual({ status: 200, body: { found: true } })
    expect(sent.at(-1)!.to).toBe("ana@example.com")
    expect(linkToken(sent.at(-1)!.text)).toBe(linkToken(sent[1].text))
  })

  it("says so when the email is not in the Event, without sending anything", async () => {
    const { ask, sent } = await lostLink()
    const before = sent.length
    expect(await ask("nadie@example.com")).toEqual({ status: 200, body: { found: false } })
    expect(sent).toHaveLength(before)
  })

  it("keeps working after the Draw", async () => {
    const { ask, add, call } = await lostLink()
    await add("Ben")
    await add("Carl")
    await call("POST", "/draw")
    expect((await ask("ana@example.com")).body).toEqual({ found: true })
  })

  it("needs the Join Link", async () => {
    const { ask } = await lostLink()
    expect((await ask("ana@example.com", "nope")).status).toBe(401)
  })

  it("is rate limited per person and per Event", async () => {
    const { ask } = await lostLink()
    for (let i = 0; i < 3; i++) expect((await ask("ana@example.com")).status).toBe(200)
    expect((await ask("ana@example.com")).body.error).toBe("rate_limited")

    const busy = await lostLink({ joinLimit: { limit: 1, windowMs: 60_000 } })
    expect((await busy.ask("nadie@example.com")).status).toBe(200)
    expect((await busy.ask("nadie@example.com")).status).toBe(429)
  })
})
