export type Config = {
  appUrl: string
  databaseFile: string
  mailer: "smtp" | "resend"
  mailFrom: string
  smtpHost: string
  smtpPort: number
  resendApiKey: string | undefined
  /** Changing it invalidates every Participant Link already emailed. */
  linkSecret: string
}

const DEV_LINK_SECRET = "dev-only-link-secret"

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mailer = env.MAILER ?? "smtp"
  if (mailer !== "smtp" && mailer !== "resend") {
    throw new Error(`MAILER must be "smtp" or "resend", got "${mailer}"`)
  }
  if (mailer === "resend" && !env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is required when MAILER=resend")
  }
  if (mailer === "resend" && (!env.LINK_SECRET || env.LINK_SECRET.length < 32)) {
    throw new Error("LINK_SECRET of at least 32 characters is required when MAILER=resend")
  }
  return {
    appUrl: (env.APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
    databaseFile: env.DATABASE_FILE ?? "data/secret-santa.db",
    mailer,
    mailFrom: env.MAIL_FROM ?? "Amigo Secreto <no-responder@amigo-secreto.local>",
    smtpHost: env.SMTP_HOST ?? "localhost",
    smtpPort: Number(env.SMTP_PORT ?? 1025),
    resendApiKey: env.RESEND_API_KEY,
    linkSecret: env.LINK_SECRET ?? DEV_LINK_SECRET,
  }
}
