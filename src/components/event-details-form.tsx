import { useState } from "react"
import type { CreateEventInput, EventDetailsInput } from "@shared/api"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Props = {
  initial?: Partial<EventDetailsInput>
  /** When set, the form also asks for the Organizer's email. */
  withOrganizerEmail?: boolean
  submitLabel: string
  pending: boolean
  onSubmit: (values: EventDetailsInput & Partial<Pick<CreateEventInput, "organizerEmail">>) => void
}

export function EventDetailsForm({
  initial,
  withOrganizerEmail = false,
  submitLabel,
  pending,
  onSubmit,
}: Props) {
  const [values, setValues] = useState({
    name: initial?.name ?? "",
    date: initial?.date ?? "",
    budget: initial?.budget ?? "",
    notes: initial?.notes ?? "",
    organizerEmail: "",
  })
  const [submitted, setSubmitted] = useState(false)

  const nameInvalid = submitted && values.name.trim() === ""
  const emailInvalid =
    submitted && withOrganizerEmail && !EMAIL_PATTERN.test(values.organizerEmail.trim())

  const set = (key: keyof typeof values) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const details: EventDetailsInput = {
      name: values.name.trim(),
      date: values.date || null,
      budget: values.budget.trim() || null,
      notes: values.notes.trim() || null,
    }
    if (!details.name) return
    if (!withOrganizerEmail) return onSubmit(details)

    const organizerEmail = values.organizerEmail.trim()
    if (EMAIL_PATTERN.test(organizerEmail)) onSubmit({ ...details, organizerEmail })
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <FieldGroup>
        <Field data-invalid={nameInvalid}>
          <FieldLabel htmlFor="event-name">Nombre del evento</FieldLabel>
          <Input
            id="event-name"
            value={values.name}
            onChange={set("name")}
            placeholder="Ej.: Navidad familia García"
            maxLength={100}
            aria-invalid={nameInvalid}
          />
          {nameInvalid && <FieldError>Escribe un nombre para el evento.</FieldError>}
        </Field>

        {withOrganizerEmail && (
          <Field data-invalid={emailInvalid}>
            <FieldLabel htmlFor="organizer-email">Tu correo</FieldLabel>
            <Input
              id="organizer-email"
              type="email"
              value={values.organizerEmail}
              onChange={set("organizerEmail")}
              placeholder="tu@correo.com"
              aria-invalid={emailInvalid}
            />
            <FieldDescription>
              Te enviaremos aquí el enlace para administrar el evento.
            </FieldDescription>
            {emailInvalid && <FieldError>Escribe un correo válido.</FieldError>}
          </Field>
        )}

        <Field>
          <FieldLabel htmlFor="event-date">Fecha del intercambio</FieldLabel>
          <Input id="event-date" type="date" value={values.date} onChange={set("date")} />
        </Field>

        <Field>
          <FieldLabel htmlFor="event-budget">Presupuesto</FieldLabel>
          <Input
            id="event-budget"
            value={values.budget}
            onChange={set("budget")}
            placeholder="Ej.: $50.000"
            maxLength={50}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="event-notes">Notas</FieldLabel>
          <Textarea
            id="event-notes"
            value={values.notes}
            onChange={set("notes")}
            placeholder="Ej.: lugar, hora o cualquier indicación para los participantes"
            maxLength={1000}
          />
          <FieldDescription>Todos los participantes verán estas notas.</FieldDescription>
        </Field>

        <Field orientation="horizontal">
          <Button type="submit" disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            {submitLabel}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  )
}
