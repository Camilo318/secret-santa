import { useMutation } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import type { CreateEventInput, CreateEventResponse } from "@shared/api"
import { EventDetailsForm } from "@/components/event-details-form"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
      saveMyEvent({ eventId: response.eventId, name: input.name, adminToken: response.adminToken })
      const state: CreatedState = {
        justCreated: true,
        adminLinkDelivery: response.adminLinkDelivery,
      }
      navigate(`/admin/${response.eventId}`, { state })
    },
    onError: () => toast.error("No pudimos crear el evento. Inténtalo de nuevo."),
  })

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 p-6">
      <Link to="/" className={buttonVariants({ variant: "link", className: "self-start px-0" })}>
        ← Volver
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Nuevo evento</CardTitle>
          <CardDescription>
            Después podrás agregar a los participantes y definir quién no puede regalarle a quién.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EventDetailsForm
            withOrganizerEmail
            submitLabel="Crear evento"
            pending={create.isPending}
            onSubmit={(values) =>
              create.mutate({ ...values, organizerEmail: values.organizerEmail! })
            }
          />
        </CardContent>
      </Card>
    </main>
  )
}
