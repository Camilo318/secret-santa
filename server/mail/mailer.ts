import nodemailer from "nodemailer"
import type { Config } from "../config"

export type EmailMessage = {
  to: string
  subject: string
  text: string
  html: string
}

export interface Mailer {
  send(message: EmailMessage): Promise<{ providerMessageId: string | null }>
}

export function createMailer(config: Config): Mailer {
  return config.mailer === "resend"
    ? resendMailer(config.resendApiKey!, config.mailFrom)
    : smtpMailer(config.smtpHost, config.smtpPort, config.mailFrom)
}

function smtpMailer(host: string, port: number, from: string): Mailer {
  const transport = nodemailer.createTransport({ host, port, secure: false })
  return {
    async send(message) {
      const info = await transport.sendMail({ from, ...message })
      return { providerMessageId: info.messageId ?? null }
    },
  }
}

function resendMailer(apiKey: string, from: string): Mailer {
  return {
    async send(message) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, ...message }),
      })
      if (!response.ok) {
        throw new Error(
          `Resend rejected the email: ${response.status} ${await response.text()}`
        )
      }
      const body = (await response.json()) as { id: string }
      return { providerMessageId: body.id }
    },
  }
}
