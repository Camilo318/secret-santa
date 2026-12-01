import type { AdminEventView, CreateEventResponse } from "../shared/api"
import { createApp } from "./app"
import { loadConfig } from "./config"
import { createDb } from "./db"
import type { EmailMessage, Mailer } from "./mail/mailer"

export function setup({
  failSending = false,
  joinLimit,
  env = {},
}: {
  failSending?: boolean
  joinLimit?: { limit: number; windowMs: number }
  env?: Record<string, string>
} = {}) {
  const sent: EmailMessage[] = []
  const mailer: Mailer = {
    async send(message) {
      if (failSending) throw new Error("SMTP down")
      sent.push(message)
      return { providerMessageId: `msg-${sent.length}` }
    },
  }
  const db = createDb(":memory:")
  const config = loadConfig({ APP_URL: "https://amigo.test", ...env })
  const app = createApp({ db, mailer, config, joinLimit })

  const request = (method: string, path: string, body?: unknown, token?: string) =>
    app.request(`/api${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  const createEvent = async (overrides: Record<string, unknown> = {}) => {
    const res = await request("POST", "/events", {
      name: "Navidad García",
      organizerEmail: "Organizer@Example.com",
      ...overrides,
    })
    return { res, body: (await res.json()) as CreateEventResponse }
  }

  /** An Event plus helpers that act as its Organizer. */
  const organizer = async () => {
    const { eventId, adminToken } = (await createEvent()).body
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await request(method, `/admin/events/${eventId}${path}`, body, adminToken)
      return { status: res.status, body: (await res.json().catch(() => null)) as AdminEventView & { error?: string } }
    }
    const add = async (name: string, excludedIds: string[] = []) => {
      const local = name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
      const email = `${local.replace(/\s+/g, ".")}@example.com`
      const res = await call("POST", "/participants", { name, email, excludedIds })
      const participant = res.body.participants?.find((p) => p.name === name)
      return { ...res, id: participant?.id ?? "" }
    }
    return { eventId, adminToken, call, add }
  }

  return { app, db, sent, request, createEvent, organizer }
}
