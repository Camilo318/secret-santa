import { useMemo, useState } from "react"
import { MoreHorizontalIcon, UserPlusIcon } from "lucide-react"
import { toast } from "sonner"
import type { AdminEventView, DeliveryKind, DeliveryStatus, ParticipantView } from "@shared/api"
import { checkFeasibility, exclusionKey, toExclusionKeys } from "@shared/draw"
import { ExclusionGrid } from "@/components/exclusion-grid"
import { ExclusionPicker } from "@/components/exclusion-picker"
import { FeasibilityAlert } from "@/components/feasibility-alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { errorMessage, useAdminMutation, type AdminContext } from "@/lib/admin"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Props = AdminContext & { view: AdminEventView }

export function ParticipantsCard({ view, ...ctx }: Props) {
  const { participants, exclusions } = view
  const locked = view.event.status === "drawn"

  const exclusionKeys = useMemo(() => toExclusionKeys(exclusions), [exclusions])
  const feasibility = useMemo(
    () => checkFeasibility(participants.map((p) => p.id), exclusions),
    [participants, exclusions],
  )
  const names = new Map(participants.map((p) => [p.id, p.name]))
  const nameOf = (id: string) => names.get(id) ?? "?"
  const highlightedIds = new Set(
    !feasibility.feasible && feasibility.reason === "over_constrained"
      ? feasibility.participantIds
      : [],
  )

  const excludedFor = (id: string) =>
    exclusions.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))

  const setExclusions = useAdminMutation(
    ctx,
    ({ participantId, excludedIds }: { participantId: string; excludedIds: string[] }) => ({
      method: "PUT",
      path: `/participants/${participantId}/exclusions`,
      body: { excludedIds },
    }),
  )
  const saveExclusions = (participantId: string, excludedIds: string[]) =>
    setExclusions.mutate(
      { participantId, excludedIds },
      { onError: (e) => toast.error(errorMessage(e)) },
    )

  const toggle = (giverId: string, recipientId: string) => {
    const current = excludedFor(giverId)
    saveExclusions(
      giverId,
      exclusionKeys.has(exclusionKey(giverId, recipientId))
        ? current.filter((id) => id !== recipientId)
        : [...current, recipientId],
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Participantes</CardTitle>
        <CardDescription>
          {locked
            ? "El sorteo ya se hizo. Puedes sumar o retirar a alguien cambiando un solo resultado. Las exclusiones se siguen viendo, pero ya no se pueden cambiar."
            : "También puedes agregar a alguien tú mismo. Cada persona recibe una invitación por correo con su enlace privado. Las exclusiones aplican en ambos sentidos. Los participantes las ven, y solo tú puedes cambiarlas."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!locked && (
          <>
            <FeasibilityAlert
              feasibility={feasibility}
              participantCount={participants.length}
              nameOf={nameOf}
            />
            <AddParticipantForm {...ctx} participants={participants} />
            <Separator />
          </>
        )}

        {locked ? (
          <div className="flex flex-col gap-3">
            <AddParticipantForm {...ctx} participants={participants} lateJoin />
            <Separator />
            {participants.map((p) => (
              <ParticipantRow
                key={p.id}
                {...ctx}
                participant={p}
                others={participants.filter((o) => o.id !== p.id)}
                excludedIds={excludedFor(p.id)}
                highlighted={false}
                locked
                onExclusionsChange={() => {}}
              />
            ))}
            {participants.length > 0 && (
              <>
                <Separator />
                <h3 className="font-medium">Exclusiones</h3>
                <ExclusionGrid
                  participants={participants}
                  exclusionKeys={exclusionKeys}
                  readOnly
                />
              </>
            )}
          </div>
        ) : participants.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UserPlusIcon />
              </EmptyMedia>
              <EmptyTitle>Aún no hay participantes</EmptyTitle>
              <EmptyDescription>
                Comparte la invitación para que se inscriban, o agrégalos tú.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Tabs defaultValue="list">
            <TabsList>
              <TabsTrigger value="list">Lista</TabsTrigger>
              <TabsTrigger value="grid">Cuadrícula</TabsTrigger>
            </TabsList>
            <TabsContent value="list" className="flex flex-col gap-3 pt-2">
              {participants.map((p) => (
                <ParticipantRow
                  key={p.id}
                  {...ctx}
                  participant={p}
                  others={participants.filter((o) => o.id !== p.id)}
                  excludedIds={excludedFor(p.id)}
                  highlighted={highlightedIds.has(p.id)}
                  locked={locked}
                  onExclusionsChange={(ids) => saveExclusions(p.id, ids)}
                />
              ))}
            </TabsContent>
            <TabsContent value="grid" className="pt-2">
              <ExclusionGrid
                participants={participants}
                exclusionKeys={exclusionKeys}
                highlightedIds={highlightedIds}
                disabled={locked || setExclusions.isPending}
                onToggle={toggle}
              />
            </TabsContent>
          </Tabs>
        )}
      </CardContent>
    </Card>
  )
}

function AddParticipantForm({
  participants,
  lateJoin = false,
  ...ctx
}: AdminContext & { participants: ParticipantView[]; lateJoin?: boolean }) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [excludedIds, setExcludedIds] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(false)

  const add = useAdminMutation(ctx, (body: { name: string; email: string; excludedIds: string[] }) => ({
    method: "POST",
    path: "/participants",
    body,
  }))

  const nameInvalid = submitted && name.trim() === ""
  const emailInvalid = submitted && !EMAIL_PATTERN.test(email.trim())
  const serverError = add.error ? errorMessage(add.error) : null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (!name.trim() || !EMAIL_PATTERN.test(email.trim())) return
    const body = { name: name.trim(), email: email.trim(), excludedIds }
    add.mutate(body, {
      onSuccess: (view) => {
        const added = view.participants.find((p) => p.email === body.email.toLowerCase())
        if (added?.lastDelivery?.status === "failed") {
          toast.warning(`${body.name} quedó en la lista, pero no pudimos enviarle el correo.`)
        } else if (lateJoin) {
          toast.success(
            `${body.name} se sumó al sorteo. Le enviamos su resultado, y avisamos a la única persona cuyo resultado cambió.`,
          )
        } else {
          toast.success(`Invitación enviada a ${body.email}`)
        }
        setName("")
        setEmail("")
        setExcludedIds([])
        setSubmitted(false)
      },
    })
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <FieldGroup>
        {lateJoin && (
          <FieldDescription>
            ¿Llegó alguien tarde? Súmalo sin repetir el sorteo: solo cambia a quién le regala una
            persona, y le avisamos por correo.
          </FieldDescription>
        )}
        <Field data-invalid={nameInvalid}>
          <FieldLabel htmlFor="participant-name">Nombre</FieldLabel>
          <Input
            id="participant-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej.: Ana María"
            maxLength={60}
            aria-invalid={nameInvalid}
          />
          {nameInvalid && <FieldError>Escribe el nombre.</FieldError>}
        </Field>
        <Field data-invalid={emailInvalid}>
          <FieldLabel htmlFor="participant-email">Correo</FieldLabel>
          <Input
            id="participant-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Ej.: ana@correo.com"
            aria-invalid={emailInvalid}
          />
          {emailInvalid && <FieldError>Escribe un correo válido.</FieldError>}
        </Field>
        {participants.length > 0 && (
          <Field>
            <FieldLabel htmlFor="participant-exclusions">No puede tocarle con</FieldLabel>
            <ExclusionPicker
              id="participant-exclusions"
              options={participants}
              value={excludedIds}
              onChange={setExcludedIds}
            />
          </Field>
        )}
        {serverError && <FieldError>{serverError}</FieldError>}
        <Field orientation="horizontal">
          <Button type="submit" disabled={add.isPending}>
            {add.isPending ? <Spinner data-icon="inline-start" /> : <UserPlusIcon data-icon="inline-start" />}
            {lateJoin ? "Sumar al sorteo" : "Agregar e invitar"}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  )
}

type BadgeStyle = { label: string; variant: "default" | "secondary" | "destructive" | "outline" }

const emailName: Record<DeliveryKind, { noun: string; feminine: boolean }> = {
  admin_link: { noun: "Enlace", feminine: false },
  invitation: { noun: "Invitación", feminine: true },
  result_notice: { noun: "Resultado", feminine: false },
  link_resend: { noun: "Enlace", feminine: false },
  assignment_changed: { noun: "Aviso de cambio", feminine: false },
  reset_notice: { noun: "Aviso de nuevo sorteo", feminine: false },
}

const problemBadge: Partial<Record<DeliveryStatus, string>> = {
  bounced: "El correo rebotó",
  complained: "Lo marcó como spam",
  failed: "No se pudo enviar",
}

const hasDeliveryProblem = (participant: ParticipantView) =>
  !!participant.lastDelivery && participant.lastDelivery.status in problemBadge

function statusBadge(participant: ParticipantView): BadgeStyle | null {
  const delivery = participant.lastDelivery
  if (delivery && hasDeliveryProblem(participant)) {
    return { label: problemBadge[delivery.status]!, variant: "destructive" }
  }
  if (participant.viewed) return { label: "Ya vio a quién le regala", variant: "default" }
  if (!delivery) return null
  if (delivery.status === "queued") return { label: "Enviando…", variant: "outline" }
  const { noun, feminine } = emailName[delivery.kind]
  const verb = delivery.status === "delivered" ? "entregad" : "enviad"
  return { label: `${noun} ${verb}${feminine ? "a" : "o"}`, variant: "secondary" }
}

function ParticipantRow({
  participant,
  others,
  excludedIds,
  highlighted,
  locked,
  onExclusionsChange,
  ...ctx
}: AdminContext & {
  participant: ParticipantView
  others: ParticipantView[]
  excludedIds: string[]
  highlighted: boolean
  locked: boolean
  onExclusionsChange: (ids: string[]) => void
}) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const badge = statusBadge(participant)
  const resend = useAdminMutation(ctx, () => ({
    method: "POST",
    path: `/participants/${participant.id}/resend`,
  }))
  const resendLabel = locked ? "Reenviar resultado" : "Reenviar invitación"
  const handleResend = () =>
    resend.mutate(undefined, {
      onSuccess: (view) => {
        const after = view.participants.find((p) => p.id === participant.id)
        if (after?.lastDelivery?.status === "failed") {
          toast.error(`No pudimos enviar el correo a ${participant.email}. Intenta más tarde.`)
        } else {
          toast.success(`${locked ? "Resultado" : "Invitación"} reenviado a ${participant.email}`)
        }
      },
      onError: (e) => toast.error(errorMessage(e)),
    })

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className={highlighted ? "truncate font-medium text-destructive" : "truncate font-medium"}>
            {participant.name}
          </span>
          <span className="truncate text-muted-foreground">{participant.email}</span>
          {participant.selfRegistered && (
            <Badge variant="outline" className="mt-1">
              Se inscribió con el enlace
            </Badge>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Opciones de ${participant.name}`} />}
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setEditing(true)}>Editar</DropdownMenuItem>
                <DropdownMenuItem disabled={resend.isPending} onClick={handleResend}>
                  {resendLabel}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setRemoving(true)}>
                  {locked ? "Retirar del sorteo" : "Quitar"}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {hasDeliveryProblem(participant) && (
        <p className="text-destructive">
          El correo no le llegó. Revisa la dirección con Editar, o pídele que revise su carpeta de
          spam y usa «{resendLabel}».
        </p>
      )}
      {others.length > 0 && (
        <Field>
          <FieldLabel htmlFor={`exclusions-${participant.id}`} className="text-muted-foreground">
            No puede tocarle con
          </FieldLabel>
          <ExclusionPicker
            id={`exclusions-${participant.id}`}
            options={others}
            value={excludedIds}
            onChange={onExclusionsChange}
            disabled={locked}
          />
        </Field>
      )}
      <EditParticipantDialog
        {...ctx}
        participant={participant}
        drawn={locked}
        open={editing}
        onOpenChange={setEditing}
      />
      <RemoveParticipantDialog
        {...ctx}
        participant={participant}
        drawn={locked}
        open={removing}
        onOpenChange={setRemoving}
      />
    </div>
  )
}

function EditParticipantDialog({
  participant,
  drawn,
  open,
  onOpenChange,
  ...ctx
}: AdminContext & {
  participant: ParticipantView
  drawn: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [name, setName] = useState(participant.name)
  const [email, setEmail] = useState(participant.email)
  const update = useAdminMutation(ctx, (body: { name: string; email: string }) => ({
    method: "PATCH",
    path: `/participants/${participant.id}`,
    body,
  }))

  const nameInvalid = name.trim() === ""
  const emailInvalid = !EMAIL_PATTERN.test(email.trim())
  const emailChanged = email.trim().toLowerCase() !== participant.email

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setName(participant.name)
      setEmail(participant.email)
      update.reset()
    }
    onOpenChange(next)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (nameInvalid || emailInvalid) return
    update.mutate(
      { name: name.trim(), email: email.trim() },
      {
        onSuccess: () => {
          toast.success(
            emailChanged
              ? `${drawn ? "Resultado" : "Nueva invitación"} enviado a ${email.trim()}`
              : "Cambios guardados",
          )
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Editar participante</DialogTitle>
            <DialogDescription>
              {drawn
                ? "Si cambias el correo, el enlace anterior deja de funcionar y enviamos su resultado al correo nuevo."
                : "Si cambias el correo, el enlace anterior deja de funcionar y enviamos uno nuevo."}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={nameInvalid}>
              <FieldLabel htmlFor={`edit-name-${participant.id}`}>Nombre</FieldLabel>
              <Input
                id={`edit-name-${participant.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                aria-invalid={nameInvalid}
              />
            </Field>
            <Field data-invalid={emailInvalid}>
              <FieldLabel htmlFor={`edit-email-${participant.id}`}>Correo</FieldLabel>
              <Input
                id={`edit-email-${participant.id}`}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={emailInvalid}
              />
            </Field>
            {update.error && <FieldError>{errorMessage(update.error)}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="submit" disabled={update.isPending || nameInvalid || emailInvalid}>
              {update.isPending && <Spinner data-icon="inline-start" />}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RemoveParticipantDialog({
  participant,
  drawn,
  open,
  onOpenChange,
  ...ctx
}: AdminContext & {
  participant: ParticipantView
  drawn: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const remove = useAdminMutation(ctx, () => ({
    method: "DELETE",
    path: `/participants/${participant.id}`,
  }))

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            ¿{drawn ? "Retirar" : "Quitar"} a {participant.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {drawn
              ? "Quien le iba a regalar pasará a regalarle a otra persona, y le avisaremos por correo. Nadie más cambia. Su enlace dejará de funcionar y no le enviaremos ningún correo."
              : "Su enlace dejará de funcionar y se borrarán sus exclusiones. No le enviaremos ningún correo."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast.success(
                    drawn
                      ? `${participant.name} se retiró del sorteo. Avisamos a la persona cuyo resultado cambió.`
                      : `${participant.name} ya no participa`,
                  )
                  onOpenChange(false)
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            {remove.isPending && <Spinner data-icon="inline-start" />}
            {drawn ? "Retirar" : "Quitar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
