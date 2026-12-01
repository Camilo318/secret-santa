import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { AdminEventView, ApiErrorCode } from "@shared/api"
import { api, ApiError } from "@/lib/api"

export const adminEventKey = (eventId: string) => ["admin-event", eventId] as const

export type AdminContext = { eventId: string; token: string }

/** A mutation on the Organizer API whose response replaces the cached admin view. */
export function useAdminMutation<TVars>(
  { eventId, token }: AdminContext,
  toRequest: (vars: TVars) => { method: string; path: string; body?: unknown },
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (vars: TVars) => {
      const { method, path, body } = toRequest(vars)
      return api<AdminEventView>(`/admin/events/${eventId}${path}`, { method, body, token })
    },
    onSuccess: (view) => queryClient.setQueryData(adminEventKey(eventId), view),
  })
}

const messages: Record<ApiErrorCode, string> = {
  unauthorized: "Tu enlace de administración ya no es válido.",
  duplicate_name: "Ya hay un participante con ese nombre.",
  duplicate_email: "Ya hay un participante con ese correo.",
  unknown_participant: "Ese participante ya no existe. Recarga la página.",
  event_drawn: "El sorteo ya se hizo, así que este cambio no está disponible.",
  not_feasible: "El sorteo no es posible con estos participantes y exclusiones.",
  event_full: "El evento ya alcanzó el máximo de participantes.",
  rate_limited: "Demasiados intentos. Espera unos minutos.",
  reset_required:
    "Este cambio movería más de un resultado del sorteo. Si de verdad lo necesitas, reinicia el sorteo.",
  event_not_drawn: "El sorteo no se ha hecho todavía.",
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const code = (error.body as { error?: ApiErrorCode } | null)?.error
    if (code && code in messages) return messages[code]
  }
  return "Algo salió mal. Inténtalo de nuevo."
}

const listFormat = new Intl.ListFormat("es", { style: "long", type: "conjunction" })

export function formatList(items: string[]): string {
  return listFormat.format(items)
}
