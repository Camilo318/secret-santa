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

export function invitationEmail(
  to: string,
  participantName: string,
  event: { name: string; date: string | null; budget: string | null },
  participantUrl: string,
): EmailMessage {
  const details = [
    event.date && `Fecha del intercambio: ${formatDate(event.date)}.`,
    event.budget && `Presupuesto: ${event.budget}.`,
  ].filter((line): line is string => Boolean(line))
  const paragraphs = [
    `Hola, ${participantName}:`,
    `Te agregaron al Amigo Secreto "${event.name}".`,
    ...details,
    "Cuando se haga el sorteo te avisaremos por correo para que veas a quién le regalas. Mientras tanto, puedes escribir tu lista de deseos: solo la verá la persona a quien le toques.",
    "Este enlace es solo para ti. No lo compartas.",
  ]
  return {
    to,
    subject: `Te invitaron al Amigo Secreto: ${event.name}`,
    text: `${paragraphs.join("\n\n")}\n\n${participantUrl}`,
    html: layout(paragraphs, { label: "Abrir mi página", url: participantUrl }),
  }
}

function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00Z`),
  )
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
