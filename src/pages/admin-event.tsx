import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useLocation, useNavigate, useParams } from "react-router"
import { toast } from "sonner"
import type { AdminEventView, EventDetailsInput, EventView } from "@shared/api"
import { DrawCard } from "@/components/draw-card"
import { EventDetailsForm } from "@/components/event-details-form"
import { ParticipantsCard } from "@/components/participants-card"
import { ShareInviteCard } from "@/components/share-invite-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { PageFrame } from "@/components/page-frame"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { adminEventKey } from "@/lib/admin"
import { api, ApiError } from "@/lib/api"
import { adminTokenFor, forgetMyEvent, saveMyEvent } from "@/lib/my-events"
import type { CreatedState } from "@/pages/new-event"

export function AdminEventPage() {
  const { eventId = "" } = useParams()
  // The Admin Link email carries the token in the URL fragment, which never reaches the server.
  const [token] = useState(
    () => window.location.hash.slice(1) || adminTokenFor(eventId)
  )
  const location = useLocation()
  const created = (location.state as CreatedState | null)?.justCreated
    ? (location.state as CreatedState)
    : null

  const query = useQuery({
    queryKey: adminEventKey(eventId),
    queryFn: () => api<AdminEventView>(`/admin/events/${eventId}`, { token }),
    enabled: Boolean(token),
    retry: (count, error) =>
      !(error instanceof ApiError && error.status === 401) && count < 2,
    // People register, open their links, and emails bounce while the Organizer has this page open.
    refetchInterval: (q) =>
      q.state.data?.event.status === "draft" ? 15_000 : 30_000,
  })

  useEffect(() => {
    if (!query.data || !token) return
    saveMyEvent({ eventId, name: query.data.event.name, adminToken: token })
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname
      )
    }
  }, [eventId, token, query.data])

  if (
    !token ||
    (query.error instanceof ApiError && query.error.status === 401)
  ) {
    return (
      <PageShell>
        <Alert variant="destructive">
          <AlertTitle>Enlace no válido</AlertTitle>
          <AlertDescription>
            Este enlace de administración no es válido o el evento fue
            eliminado. Abre el enlace que te llegó por correo al crear el
            evento.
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
          <AlertTitle>No pudimos cargar el evento</AlertTitle>
          <AlertDescription>
            Revisa tu conexión y recarga la página.
          </AlertDescription>
        </Alert>
      </PageShell>
    )
  }

  const { event } = query.data
  return (
    <PageShell>
      <header className="flex items-center justify-between gap-3">
        <h1 className="truncate font-heading text-display-sm">{event.name}</h1>
        <Badge variant={event.status === "drawn" ? "default" : "secondary"}>
          {event.status === "drawn" ? "Sorteado" : "Borrador"}
        </Badge>
      </header>

      {created && (
        <CreatedNotice
          event={event}
          token={token}
          delivery={created.adminLinkDelivery}
        />
      )}

      {event.status === "drawn" ? (
        <>
          <DrawCard eventId={event.id} token={token} view={query.data} />
          <ParticipantsCard
            eventId={event.id}
            token={token}
            view={query.data}
          />
        </>
      ) : (
        <>
          {query.data.joinToken && (
            <ShareInviteCard
              eventId={event.id}
              token={token}
              view={query.data}
              joinToken={query.data.joinToken}
            />
          )}
          <ParticipantsCard
            eventId={event.id}
            token={token}
            view={query.data}
          />
          <DrawCard eventId={event.id} token={token} view={query.data} />
        </>
      )}
      <EventDetailsCard event={event} token={token} />
      <DeleteEventCard event={event} token={token} />
    </PageShell>
  )
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <PageFrame>{children}</PageFrame>
}

function CreatedNotice({
  event,
  token,
  delivery,
}: {
  event: EventView
  token: string
  delivery: CreatedState["adminLinkDelivery"]
}) {
  const adminUrl = `${window.location.origin}/admin/${event.id}#${token}`

  if (delivery === "sent") {
    return (
      <Alert>
        <AlertTitle>¡Evento creado!</AlertTitle>
        <AlertDescription>
          Te enviamos el enlace de administración a {event.organizerEmail}.
          Guárdalo: es la forma de volver a este evento desde otro dispositivo.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <Alert variant="destructive">
      <AlertTitle>No pudimos enviarte el correo</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        El evento se creó, pero el enlace de administración no llegó a{" "}
        {event.organizerEmail}. Cópialo y guárdalo en un lugar seguro:
        <div className="flex gap-2">
          <Input
            readOnly
            value={adminUrl}
            onFocus={(e) => e.currentTarget.select()}
          />
          <Button
            variant="outline"
            onClick={() =>
              navigator.clipboard
                .writeText(adminUrl)
                .then(() => toast.success("Enlace copiado"))
            }
          >
            Copiar
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}

function EventDetailsCard({
  event,
  token,
}: {
  event: EventView
  token: string
}) {
  const queryClient = useQueryClient()
  const update = useMutation({
    mutationFn: (input: EventDetailsInput) =>
      api<AdminEventView>(`/admin/events/${event.id}`, {
        method: "PATCH",
        body: input,
        token,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(adminEventKey(event.id), data)
      toast.success("Cambios guardados")
    },
    onError: () => toast.error("No pudimos guardar los cambios."),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Detalles</CardTitle>
        <CardDescription>
          Los participantes verán estos datos en su página.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EventDetailsForm
          initial={event}
          submitLabel="Guardar cambios"
          pending={update.isPending}
          onSubmit={(values) => update.mutate(values)}
        />
      </CardContent>
    </Card>
  )
}

function DeleteEventCard({
  event,
  token,
}: {
  event: EventView
  token: string
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () =>
      api<null>(`/admin/events/${event.id}`, { method: "DELETE", token }),
    onSuccess: () => {
      forgetMyEvent(event.id)
      toast.success("Evento eliminado")
      navigate("/")
    },
    onError: () => toast.error("No pudimos eliminar el evento."),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Eliminar evento</CardTitle>
        <CardDescription>
          Se borran para siempre los participantes, las exclusiones, el sorteo y
          las listas de deseos.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger render={<Button variant="destructive" />}>
            Eliminar evento
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Eliminar "{event.name}"?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta acción no se puede deshacer. Los enlaces de los
                participantes dejarán de funcionar.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                {remove.isPending && <Spinner data-icon="inline-start" />}
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  )
}
