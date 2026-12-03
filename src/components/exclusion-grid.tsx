import { CheckIcon, XIcon } from "lucide-react"
import { cn } from "cn"
import type { ParticipantView } from "@shared/api"
import { isExcluded } from "@shared/draw"

const noHighlights: ReadonlySet<string> = new Set()

type Props = {
  participants: Pick<ParticipantView, "id" | "name">[]
  exclusionKeys: ReadonlySet<string>
  /** Participants named by the feasibility check, highlighted in their row. */
  highlightedIds?: ReadonlySet<string>
  /** Drawn Events, and every Participant, get a grid that cannot be edited. */
  readOnly?: boolean
  disabled?: boolean
  onToggle?: (giverId: string, recipientId: string) => void
}

export function ExclusionGrid({
  participants,
  exclusionKeys,
  highlightedIds = noHighlights,
  readOnly = false,
  disabled = false,
  onToggle,
}: Props) {
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-1 text-sm">
          <caption className="sr-only">
            Filas: quién regala. Columnas: quién recibe. Verde: permitido. Rojo:
            excluido.
          </caption>
          <thead>
            <tr>
              <td />
              {participants.map((r) => (
                <th
                  key={r.id}
                  scope="col"
                  className="max-w-8 p-0 align-bottom font-normal text-muted-foreground"
                >
                  <span className="inline-block max-h-28 rotate-180 truncate [writing-mode:vertical-rl]">
                    {r.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {participants.map((giver) => (
              <tr key={giver.id}>
                <th
                  scope="row"
                  className={cn(
                    "max-w-40 truncate pr-2 text-left font-normal",
                    highlightedIds.has(giver.id) &&
                      "font-medium text-destructive"
                  )}
                >
                  {giver.name}
                </th>
                {participants.map((recipient) => {
                  if (giver.id === recipient.id) {
                    return (
                      <td key={recipient.id} className="p-0">
                        <span
                          className="block size-6 rounded-md bg-muted md:size-8"
                          aria-label={`${giver.name} no puede regalarse a sí mismo`}
                        />
                      </td>
                    )
                  }
                  const excluded = isExcluded(
                    exclusionKeys,
                    giver.id,
                    recipient.id
                  )
                  const names = `${giver.name} y ${recipient.name}`
                  const label = `${names}: ${excluded ? "excluidos" : "permitido"}`
                  const className = cn(
                    "flex size-6 items-center justify-center rounded-md text-background md:size-8",
                    excluded ? "bg-destructive" : "bg-success"
                  )
                  const icon = excluded ? (
                    <XIcon className="size-4" />
                  ) : (
                    <CheckIcon className="size-4" />
                  )
                  return (
                    <td key={recipient.id} className="p-0">
                      {readOnly ? (
                        <span
                          role="img"
                          aria-label={label}
                          title={names}
                          className={className}
                        >
                          {icon}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={disabled}
                          aria-pressed={excluded}
                          aria-label={label}
                          title={names}
                          onClick={() => onToggle?.(giver.id, recipient.id)}
                          className={cn(
                            className,
                            "transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
                          )}
                        >
                          {icon}
                        </button>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground">
        {readOnly
          ? "Cada fila es quien regala y cada columna quién recibe. Verde: pueden tocarse. Rojo: no pueden. La exclusión aplica en ambos sentidos."
          : "Cada fila es quien regala y cada columna quién recibe. Toca una casilla para permitir o excluir esa pareja; la exclusión aplica en ambos sentidos."}
      </p>
    </div>
  )
}
