import { useState } from "react"
import { CopyIcon, RefreshCwIcon, Share2Icon } from "lucide-react"
import { toast } from "sonner"
import type { AdminEventView } from "@shared/api"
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
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { errorMessage, useAdminMutation, type AdminContext } from "@/lib/admin"

export function ShareInviteCard({
  view,
  joinToken,
  ...ctx
}: AdminContext & { view: AdminEventView; joinToken: string }) {
  const [confirmRotate, setConfirmRotate] = useState(false)
  const rotate = useAdminMutation(ctx, () => ({ method: "POST", path: "/join-link/rotate" }))

  const url = `${window.location.origin}/e/${ctx.eventId}/unirse#${joinToken}`
  const message = `¡Únete al Amigo Secreto "${view.event.name}"! Inscríbete con tu nombre y correo aquí:`

  const copy = () =>
    navigator.clipboard
      .writeText(`${message} ${url}`)
      .then(() => toast.success("Invitación copiada. Pégala en el chat del grupo."))
      .catch(() => toast.error("No pudimos copiarla. Copia el enlace a mano."))

  const share = async () => {
    if (!navigator.share) return copy()
    try {
      await navigator.share({ title: view.event.name, text: message, url })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) await copy()
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invita a los participantes</CardTitle>
        <CardDescription>
          Comparte este enlace en el chat del grupo. Cada persona se inscribe con su nombre y correo, y
          tú solo defines las exclusiones. Deja de funcionar cuando hagas el sorteo.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input
          readOnly
          value={url}
          aria-label="Enlace de inscripción"
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={share}>
            <Share2Icon data-icon="inline-start" />
            Compartir invitación
          </Button>
          <Button variant="outline" onClick={copy}>
            <CopyIcon data-icon="inline-start" />
            Copiar
          </Button>
          <AlertDialog open={confirmRotate} onOpenChange={setConfirmRotate}>
            <AlertDialogTrigger render={<Button variant="ghost" />}>
              <RefreshCwIcon data-icon="inline-start" />
              Cambiar enlace
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Cambiar el enlace de inscripción?</AlertDialogTitle>
                <AlertDialogDescription>
                  El enlace actual dejará de funcionar y tendrás que compartir el nuevo. Quienes ya se
                  inscribieron siguen participando.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  disabled={rotate.isPending}
                  onClick={() =>
                    rotate.mutate(undefined, {
                      onSuccess: () => {
                        setConfirmRotate(false)
                        toast.success("Enlace cambiado. Comparte el nuevo.")
                      },
                      onError: (e) => toast.error(errorMessage(e)),
                    })
                  }
                >
                  {rotate.isPending && <Spinner data-icon="inline-start" />}
                  Cambiar enlace
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
    </Card>
  )
}
