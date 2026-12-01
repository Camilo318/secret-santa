import { useState } from "react"
import { CheckCheckIcon, ShuffleIcon } from "lucide-react"
import { toast } from "sonner"
import type { AdminEventView } from "@shared/api"
import { checkFeasibility } from "@shared/draw"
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
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { errorMessage, useAdminMutation, type AdminContext } from "@/lib/admin"

const drawnAtFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeStyle: "short" })

export function DrawCard({ view, ...ctx }: AdminContext & { view: AdminEventView }) {
  const { event, participants } = view

  if (event.status === "drawn") {
    const viewed = participants.filter((p) => p.viewed).length
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCheckIcon className="size-5 text-success" aria-hidden />
            Sorteo hecho
          </CardTitle>
          <CardDescription>
            {event.drawnAt && `El ${drawnAtFormat.format(new Date(event.drawnAt))}. `}
            Cada participante recibió un correo para ver a quién le regala. Tú no puedes verlo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {viewed === participants.length
            ? "Todos ya vieron a quién le regalan."
            : `${viewed} de ${participants.length} ya vieron a quién le regalan.`}
        </CardContent>
      </Card>
    )
  }

  return <DrawAction {...ctx} view={view} />
}

function DrawAction({ view, ...ctx }: AdminContext & { view: AdminEventView }) {
  const [open, setOpen] = useState(false)
  const { participants, exclusions } = view
  const feasible = checkFeasibility(
    participants.map((p) => p.id),
    exclusions,
  ).feasible
  const runDraw = useAdminMutation(ctx, () => ({ method: "POST", path: "/draw" }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sorteo</CardTitle>
        <CardDescription>
          {feasible
            ? "Cuando estén todos, haz el sorteo. Cada persona recibirá un correo para ver a quién le regala; tú no lo verás."
            : "Resuelve lo que falta en Participantes para poder hacer el sorteo."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger render={<Button disabled={!feasible} />}>
            <ShuffleIcon data-icon="inline-start" />
            Hacer el sorteo
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>¿Hacer el sorteo con {participants.length} participantes?</AlertDialogTitle>
              <AlertDialogDescription>
                Enviaremos un correo a cada uno. Después ya no podrás cambiar las exclusiones.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                disabled={runDraw.isPending}
                onClick={() =>
                  runDraw.mutate(undefined, {
                    onSuccess: (result) => {
                      setOpen(false)
                      const failed = result.participants.filter((p) => p.lastDelivery === "failed")
                      if (failed.length > 0) {
                        toast.warning(
                          `Sorteo hecho, pero no pudimos enviar ${failed.length === 1 ? "1 correo" : `${failed.length} correos`}.`,
                        )
                      } else {
                        toast.success("¡Sorteo hecho! Ya les enviamos los correos.")
                      }
                    },
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                {runDraw.isPending && <Spinner data-icon="inline-start" />}
                Hacer el sorteo
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  )
}
