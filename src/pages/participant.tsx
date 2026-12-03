import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import { WISHLIST_MAX_LENGTH, type ParticipantPageView } from "@shared/api"
import { toExclusionKeys } from "@shared/draw"
import { ExclusionGrid } from "@/components/exclusion-grid"
import { PageFrame } from "@/components/page-frame"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError } from "@/lib/api"
import {
  participantLinkFor,
  saveParticipantLink,
} from "@/lib/participant-links"

const participantKey = (token: string) => ["participant", token] as const

export function ParticipantPage() {
  const { eventId } = useParams()
  const navigate = useNavigate()
  // Emails carry the Participant Link in the URL fragment, which never reaches the server.
  const [token] = useState(
    () =>
      window.location.hash.slice(1) ||
      (eventId ? participantLinkFor(eventId) : undefined)
  )

  const query = useQuery({
    queryKey: participantKey(token ?? ""),
    queryFn: () => api<ParticipantPageView>("/me", { token }),
    enabled: Boolean(token),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 401) && count < 2,
  })

  const loadedEventId = query.data?.event.id
  useEffect(() => {
    if (!loadedEventId || !token) return
    saveParticipantLink(loadedEventId, token)
    if (window.location.hash || eventId !== loadedEventId) {
      navigate(`/p/${loadedEventId}`, { replace: true })
    }
  }, [loadedEventId, token, eventId, navigate])

  if (
    !token ||
    (query.error instanceof ApiError && query.error.status === 401)
  ) {
    return (
      <PageShell>
        <Alert variant="destructive">
          <AlertTitle>Enlace no válido</AlertTitle>
          <AlertDescription>
            Este enlace ya no funciona. Abre el correo más reciente que te llegó
            de Secret Claus. Si no lo encuentras, abre el enlace de inscripción
            que compartieron en el grupo y pide tu enlace de nuevo, o escríbele
            a quien organiza.
          </AlertDescription>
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
          <AlertTitle>No pudimos cargar tu página</AlertTitle>
          <AlertDescription>
            Revisa tu conexión y recarga la página.
          </AlertDescription>
        </Alert>
      </PageShell>
    )
  }

  const { event, me, recipient, participants, exclusions } = query.data
  return (
    <PageShell>
      <header className="flex flex-col gap-2">
        <p className="text-muted-foreground">Hola, {me.name}</p>
        <h1 className="font-heading text-display-sm text-balance">
          {event.name}
        </h1>
        <EventFacts event={event} />
      </header>

      {recipient ? (
        <Card>
          <CardHeader>
            <CardDescription>Te tocó regalarle a</CardDescription>
            <p className="font-heading text-display-sm text-balance">
              {recipient.name}
            </p>
            <CardAction className="self-end">
              <img
                src="/santa-claus-alt-256.png"
                alt=""
                width={256}
                height={256}
                className="w-20 select-none sm:w-24"
              />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            <h2 className="font-medium">Su lista de deseos</h2>
            {recipient.wishlist ? (
              <p className="whitespace-pre-wrap">{recipient.wishlist}</p>
            ) : (
              <p className="text-muted-foreground">
                {recipient.name} aún no ha escrito nada. Vuelve a mirar más
                adelante.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <Alert className="flex items-center gap-3 px-3 py-3 sm:px-4">
          <img
            src="/fox-256.png"
            alt=""
            width={256}
            height={256}
            className="w-16 shrink-0 select-none sm:w-20"
          />
          <div className="min-w-0">
            <AlertTitle>El sorteo aún no se ha hecho</AlertTitle>
            <AlertDescription>
              Te avisaremos por correo cuando sepas a quién le regalas. Mientras
              tanto, escribe tu lista de deseos.
            </AlertDescription>
          </div>
        </Alert>
      )}

      <WishlistCard token={token} initial={me.wishlist} />
      <ExclusionsCard participants={participants} exclusions={exclusions} />
    </PageShell>
  )
}

function ExclusionsCard({
  participants,
  exclusions,
}: {
  participants: ParticipantPageView["participants"]
  exclusions: ParticipantPageView["exclusions"]
}) {
  const exclusionKeys = useMemo(() => toExclusionKeys(exclusions), [exclusions])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Exclusiones</CardTitle>
        <CardDescription>
          Quién no puede regalarle a quién. Solo quien organiza puede
          cambiarlas.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ExclusionGrid
          participants={participants}
          exclusionKeys={exclusionKeys}
          readOnly
        />
      </CardContent>
    </Card>
  )
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <PageFrame>{children}</PageFrame>
}

const dateFormat = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "long",
  timeZone: "UTC",
})

function EventFacts({ event }: { event: ParticipantPageView["event"] }) {
  const facts = [
    event.date &&
      `Intercambio: ${dateFormat.format(new Date(`${event.date}T00:00:00Z`))}`,
    event.budget && `Presupuesto: ${event.budget}`,
  ].filter(Boolean)
  return (
    <>
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1 text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {event.notes && <p className="whitespace-pre-wrap">{event.notes}</p>}
    </>
  )
}

function WishlistCard({ token, initial }: { token: string; initial: string }) {
  const queryClient = useQueryClient()
  const [wishlist, setWishlist] = useState(initial)
  const save = useMutation({
    mutationFn: () =>
      api<ParticipantPageView>("/me/wishlist", {
        method: "PUT",
        body: { wishlist },
        token,
      }),
    onSuccess: (view) => {
      queryClient.setQueryData(participantKey(token), view)
      setWishlist(view.me.wishlist)
      toast.success("Lista de deseos guardada")
    },
    onError: () =>
      toast.error("No pudimos guardar tu lista. Inténtalo de nuevo."),
  })
  const dirty = wishlist.trim() !== initial

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tu lista de deseos</CardTitle>
        <CardDescription>
          Solo la verá la persona que te regale. Puedes cambiarla cuando
          quieras.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <Field>
            <FieldLabel htmlFor="wishlist" className="sr-only">
              Tu lista de deseos
            </FieldLabel>
            <Textarea
              id="wishlist"
              value={wishlist}
              onChange={(e) => setWishlist(e.target.value)}
              maxLength={WISHLIST_MAX_LENGTH}
              className="min-h-28"
              placeholder="Ej.: talla M, me gustan los libros de cocina, nada de chocolates…"
            />
            <FieldDescription>
              {wishlist.length} / {WISHLIST_MAX_LENGTH}
            </FieldDescription>
          </Field>
          <Button
            type="submit"
            className="self-start"
            disabled={!dirty || save.isPending}
          >
            {save.isPending && <Spinner data-icon="inline-start" />}
            Guardar lista
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
