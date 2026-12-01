import type { EmailMessage } from "./mailer"

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function layout(paragraphs: string[], action: { label: string; url: string }): string {
  const body = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("")
  return `<!doctype html><html lang="es"><body style="font-family:sans-serif;line-height:1.5">${body}<p><a href="${escapeHtml(action.url)}">${escapeHtml(action.label)}</a></p></body></html>`
}

export function adminLinkEmail(to: string, eventName: string, adminUrl: string): EmailMessage {
  const paragraphs = [
    `Creaste el evento "${eventName}".`,
    "Con este enlace puedes administrarlo: agregar participantes, definir exclusiones y hacer el sorteo. Guárdalo y no lo compartas.",
  ]
  return {
    to,
    subject: `Administra tu evento: ${eventName}`,
    text: `${paragraphs.join("\n\n")}\n\n${adminUrl}`,
    html: layout(paragraphs, { label: "Administrar evento", url: adminUrl }),
  }
}
