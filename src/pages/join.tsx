import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { MailCheckIcon } from "lucide-react"
import { useParams } from "react-router"
import type {
  ApiErrorCode,
  JoinPageView,
  JoinResponse,
  LostLinkResponse,
} from "@shared/api"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { PageFrame } from "@/components/page-frame"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { api, ApiError } from "@/lib/api"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const dateFormat = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "long",
  timeZone: "UTC",
})

const joinErrors: Partial<Record<ApiErrorCode, string>> = {
  duplicate_name:
    "Ya hay alguien inscrito con ese nombre. Agrega tu apellido o un apodo.",
  event_drawn: "El sorteo ya se hizo. Pídele a quien organiza que te agregue.",
  event_full: "Este evento ya alcanzó el máximo de participantes.",
  rate_limited:
    "Hay demasiadas inscripciones en este momento. Espera unos minutos e inténtalo de nuevo.",
  unauthorized:
    "Este enlace de inscripción ya no funciona. Pide el enlace nuevo a quien organiza.",
}

const lostLinkErrors: Partial<Record<ApiErrorCode, string>> = {
  ...joinErrors,
  rate_limited:
    "Ya pediste tu enlace varias veces. Revisa tu correo, también la carpeta de spam, o inténtalo en una hora.",
}

function joinErrorMessage(error: unknown, messages = joinErrors): string {
  const code =
    error instanceof ApiError
      ? (error.body as { error?: ApiErrorCode } | null)?.error
      : undefined
  return (code && messages[code]) ?? "Algo salió mal. Inténtalo de nuevo."
}

export function JoinPage() {
  const { eventId = "" } = useParams()
  // The Join Link carries its token in the URL fragment, which never reaches the server.
  const [token] = useState(() => window.location.hash.slice(1))

  const query = useQuery({
    queryKey: ["join", eventId, token],
    queryFn: () => api<JoinPageView>(`/join/${eventId}`, { token }),
    enabled: Boolean(token),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 401) && count < 2,
  })

  if (
    !token ||
    (query.error instanceof ApiError && query.error.status === 401)
  ) {
    return (
      <PageShell>
        <Alert variant="destructive">
          <AlertTitle>Enlace no válido</AlertTitle>
          <AlertDescription>{joinErrors.unauthorized}</AlertDescription>
        </Alert>
      </PageShell>
    )
  }

  if (query.isPending) {
    return (
      <PageShell>
        <Spinner className="self-center" />
      </PageShell>
    )
  }

  if (query.isError) {
    return (
      <PageShell>
        <Alert variant="destructive">
          <AlertTitle>No pudimos cargar el evento</AlertTitle>
          <AlertDescription>
            Revisa tu conexión y recarga la página.
          </AlertDescription>
        </Alert>
      </PageShell>
    )
  }

  const { event } = query.data
  const facts = [
    event.date &&
      `Intercambio: ${dateFormat.format(new Date(`${event.date}T00:00:00Z`))}`,
    event.budget && `Presupuesto: ${event.budget}`,
  ].filter(Boolean)

  return (
    <PageShell>
      <header className="flex flex-col gap-2">
        <div className="flex w-fit max-w-full items-start gap-3">
          <div className="min-w-0">
            <p className="text-muted-foreground">Te invitaron a Secret Claus</p>
            <h1 className="font-heading text-display-sm text-balance">
              {event.name}
            </h1>
          </div>
          <img
            src="/rabbit-256.png"
            alt=""
            width={256}
            height={256}
            className="w-20 shrink-0 select-none"
          />
        </div>
        {facts.length > 0 && (
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}
        {event.notes && <p className="whitespace-pre-wrap">{event.notes}</p>}
      </header>
      {event.status === "drawn" ? (
        <Alert>
          <AlertTitle>Las inscripciones están cerradas</AlertTitle>
          <AlertDescription>{joinErrors.event_drawn}</AlertDescription>
        </Alert>
      ) : (
        <JoinForm eventId={eventId} token={token} />
      )}
      <LostLinkForm eventId={eventId} token={token} />
    </PageShell>
  )
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <PageFrame className="max-w-md">{children}</PageFrame>
}

function LostLinkForm({ eventId, token }: { eventId: string; token: string }) {
  const [email, setEmail] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const resend = useMutation({
    mutationFn: (body: { email: string }) =>
      api<LostLinkResponse>(`/join/${eventId}/resend`, {
        method: "POST",
        body,
        token,
      }),
  })
  const emailInvalid = submitted && !EMAIL_PATTERN.test(email.trim())

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>¿Perdiste tu enlace?</CardTitle>
        <CardDescription>
          Si ya estás en la lista, escribe tu correo y te lo enviamos de nuevo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            setSubmitted(true)
            if (!EMAIL_PATTERN.test(email.trim())) return
            resend.mutate({ email: email.trim() })
          }}
        >
          <FieldGroup>
            <Field data-invalid={emailInvalid}>
              <FieldLabel htmlFor="lost-link-email">Tu correo</FieldLabel>
              <Input
                id="lost-link-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  resend.reset()
                }}
                placeholder="Ej.: ana@correo.com"
                autoComplete="email"
                aria-invalid={emailInvalid}
              />
              {emailInvalid && (
                <FieldError>Escribe un correo válido.</FieldError>
              )}
            </Field>
            {resend.data &&
              (resend.data.found ? (
                <Alert>
                  <MailCheckIcon />
                  <AlertTitle>Revisa tu correo</AlertTitle>
                  <AlertDescription>
                    Te enviamos tu enlace a {resend.variables.email}. Si no lo
                    ves en unos minutos, revisa la carpeta de spam.
                  </AlertDescription>
                </Alert>
              ) : (
                <FieldError>
                  Ese correo no está en este evento. Revisa que esté bien
                  escrito, o pídele a quien organiza que te agregue.
                </FieldError>
              ))}
            {resend.error && (
              <FieldError>
                {joinErrorMessage(resend.error, lostLinkErrors)}
              </FieldError>
            )}
            <Button type="submit" variant="outline" disabled={resend.isPending}>
              {resend.isPending && <Spinner data-icon="inline-start" />}
              Enviarme mi enlace
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

function JoinForm({ eventId, token }: { eventId: string; token: string }) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const join = useMutation({
    mutationFn: (body: { name: string; email: string }) =>
      api<JoinResponse>(`/join/${eventId}`, { method: "POST", body, token }),
  })

  if (join.data) {
    const sentTo = join.variables.email
    return (
      <Alert>
        <MailCheckIcon />
        <AlertTitle>
          {join.data.result === "registered"
            ? "¡Listo, ya estás en la lista!"
            : "Ya estabas en la lista"}
        </AlertTitle>
        <AlertDescription>
          {join.data.delivery === "failed"
            ? `No pudimos enviar el correo a ${sentTo}. Avísale a quien organiza para que revise tu correo.`
            : `Te enviamos tu enlace personal a ${sentTo}. Ábrelo para escribir tu lista de deseos; por ahí mismo verás a quién le regalas después del sorteo.`}
        </AlertDescription>
      </Alert>
    )
  }

  const nameInvalid = submitted && name.trim() === ""
  const emailInvalid = submitted && !EMAIL_PATTERN.test(email.trim())

  return (
    <Card>
      <CardHeader>
        <CardTitle>Inscríbete</CardTitle>
        <CardDescription>
          Te enviaremos por correo tu enlace personal para participar.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            setSubmitted(true)
            if (!name.trim() || !EMAIL_PATTERN.test(email.trim())) return
            join.mutate({ name: name.trim(), email: email.trim() })
          }}
        >
          <FieldGroup>
            <Field data-invalid={nameInvalid}>
              <FieldLabel htmlFor="join-name">Tu nombre</FieldLabel>
              <Input
                id="join-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej.: Ana María"
                maxLength={60}
                autoComplete="name"
                aria-invalid={nameInvalid}
              />
              {nameInvalid ? (
                <FieldError>Escribe tu nombre.</FieldError>
              ) : (
                <FieldDescription>
                  Así te verá quien te regale.
                </FieldDescription>
              )}
            </Field>
            <Field data-invalid={emailInvalid}>
              <FieldLabel htmlFor="join-email">Tu correo</FieldLabel>
              <Input
                id="join-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Ej.: ana@correo.com"
                autoComplete="email"
                aria-invalid={emailInvalid}
              />
              {emailInvalid && (
                <FieldError>Escribe un correo válido.</FieldError>
              )}
            </Field>
            {join.error && (
              <FieldError>{joinErrorMessage(join.error)}</FieldError>
            )}
            <Button type="submit" disabled={join.isPending}>
              {join.isPending && <Spinner data-icon="inline-start" />}
              Inscribirme
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
