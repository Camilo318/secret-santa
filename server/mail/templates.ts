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

/** Never names the Recipient: the email may be read over someone's shoulder or forwarded. */
export function resultNoticeEmail(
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
    `¡Ya se hizo el sorteo del Amigo Secreto "${event.name}"!`,
    "Entra a tu página para ver a quién le regalas y lo que esa persona escribió en su lista de deseos.",
    ...details,
    "Este enlace es solo para ti. No lo compartas.",
  ]
  return {
    to,
    subject: `Ya tienes Amigo Secreto: ${event.name}`,
    text: `${paragraphs.join("\n\n")}\n\n${participantUrl}`,
    html: layout(paragraphs, { label: "Ver a quién le regalo", url: participantUrl }),
  }
}

export function linkResendEmail(
  to: string,
  participantName: string,
  eventName: string,
  participantUrl: string,
): EmailMessage {
  const paragraphs = [
    `Hola, ${participantName}:`,
    `Ya estabas en la lista del Amigo Secreto "${eventName}". Este es tu enlace personal, por si lo perdiste.`,
    "Este enlace es solo para ti. No lo compartas.",
  ]
  return {
    to,
    subject: `Tu enlace del Amigo Secreto: ${eventName}`,
    text: `${paragraphs.join("\n\n")}\n\n${participantUrl}`,
    html: layout(paragraphs, { label: "Abrir mi página", url: participantUrl }),
  }
}

/** Sent to the one Giver a Late Join or Withdrawal Splice moved. Never names the new Recipient. */
export function assignmentChangedEmail(
  to: string,
  participantName: string,
  eventName: string,
  participantUrl: string,
): EmailMessage {
  const paragraphs = [
    `Hola, ${participantName}:`,
    `Hubo un cambio de participantes en el Amigo Secreto "${eventName}" y ahora le regalas a otra persona.`,
    "Entra a tu página para ver a quién le regalas ahora y su lista de deseos.",
    "Este enlace es solo para ti. No lo compartas.",
  ]
  return {
    to,
    subject: `Cambió tu Amigo Secreto: ${eventName}`,
    text: `${paragraphs.join("\n\n")}\n\n${participantUrl}`,
    html: layout(paragraphs, { label: "Ver a quién le regalo ahora", url: participantUrl }),
  }
}

/** Sent on Reset to Participants who had already Viewed, so nobody shops for a stale Assignment. */
export function resetNoticeEmail(
  to: string,
  participantName: string,
  eventName: string,
  participantUrl: string,
): EmailMessage {
  const paragraphs = [
    `Hola, ${participantName}:`,
    `Quien organiza el Amigo Secreto "${eventName}" reinició el sorteo. La persona que te había tocado ya no vale, así que no le compres nada todavía.`,
    "Te avisaremos por correo cuando se haga el nuevo sorteo. Tu lista de deseos se mantiene.",
  ]
  return {
    to,
    subject: `Se reinició el sorteo: ${eventName}`,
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
