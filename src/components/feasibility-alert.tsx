import { CircleCheckIcon, TriangleAlertIcon, UsersIcon } from "lucide-react"
import { MIN_PARTICIPANTS, type Feasibility } from "@shared/draw"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { formatList } from "@/lib/admin"

type Props = {
  feasibility: Feasibility
  participantCount: number
  nameOf: (id: string) => string
}

export function FeasibilityAlert({ feasibility, participantCount, nameOf }: Props) {
  if (feasibility.feasible) {
    return (
      <Alert>
        <CircleCheckIcon />
        <AlertTitle>El sorteo es posible</AlertTitle>
        <AlertDescription>Con estas exclusiones, todos tienen a quién regalarle.</AlertDescription>
      </Alert>
    )
  }

  if (feasibility.reason === "too_few_participants") {
    const missing = MIN_PARTICIPANTS - participantCount
    return (
      <Alert>
        <UsersIcon />
        <AlertTitle>Faltan participantes</AlertTitle>
        <AlertDescription>
          Se necesitan al menos {MIN_PARTICIPANTS} personas para el sorteo.{" "}
          {missing === 1 ? "Agrega 1 más." : `Agrega ${missing} más.`}
        </AlertDescription>
      </Alert>
    )
  }

  const people = feasibility.participantIds.map(nameOf)
  const shared = feasibility.sharedRecipientIds.map(nameOf)
  const description =
    shared.length === 0
      ? `${people[0]} no puede regalarle a nadie. Quita alguna de sus exclusiones.`
      : `${formatList(people)} solo pueden regalarle a ${formatList(shared)}, y no alcanza para todos. Quita alguna de sus exclusiones.`

  return (
    <Alert variant="destructive">
      <TriangleAlertIcon />
      <AlertTitle>El sorteo no es posible</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  )
}
