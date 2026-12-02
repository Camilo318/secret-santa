import { useMutation } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import type { CreateEventInput, CreateEventResponse } from "@shared/api"
import { EventDetailsForm } from "@/components/event-details-form"
import { PageFrame } from "@/components/page-frame"
import { Card, CardContent } from "@/components/ui/card"
import { api } from "@/lib/api"
import { saveMyEvent } from "@/lib/my-events"

export type CreatedState = {
  justCreated: true
  adminLinkDelivery: CreateEventResponse["adminLinkDelivery"]
}

export function NewEventPage() {
  const navigate = useNavigate()

  const create = useMutation({
    mutationFn: (input: CreateEventInput) =>
      api<CreateEventResponse>("/events", { method: "POST", body: input }),
    onSuccess: (response, input) => {
      saveMyEvent({
        eventId: response.eventId,
        name: input.name,
        adminToken: response.adminToken,
      })
      const state: CreatedState = {
        justCreated: true,
        adminLinkDelivery: response.adminLinkDelivery,
      }
      navigate(`/admin/${response.eventId}`, { state })
    },
    onError: () =>
      toast.error("No pudimos crear el evento. Inténtalo de nuevo."),
  })

  return (
    <PageFrame className="max-w-xl">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-display-sm">Nuevo evento</h1>
        <p className="max-w-[42ch] text-prose text-muted-foreground">
          Después podrás agregar a los participantes y definir quién no puede
          regalarle a quién.
        </p>
      </header>
      <Card>
        <CardContent>
          <EventDetailsForm
            withOrganizerEmail
            submitLabel="Crear evento"
            pending={create.isPending}
            onSubmit={(values) =>
              create.mutate({
                ...values,
                organizerEmail: values.organizerEmail!,
              })
            }
          />
        </CardContent>
      </Card>
    </PageFrame>
  )
}
