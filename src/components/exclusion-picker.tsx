import { Fragment } from "react"
import type { ParticipantView } from "@shared/api"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox"

type Props = {
  id?: string
  /** Everyone who could be excluded; never includes the Participant being edited. */
  options: Pick<ParticipantView, "id" | "name">[]
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
  "aria-label"?: string
}

export function ExclusionPicker({ id, options, value, onChange, disabled, ...rest }: Props) {
  const anchor = useComboboxAnchor()
  const names = new Map(options.map((o) => [o.id, o.name]))

  return (
    <Combobox
      multiple
      autoHighlight
      items={options.map((o) => o.id)}
      value={value}
      onValueChange={(ids: string[]) => onChange(ids)}
      itemToStringLabel={(item: string) => names.get(item) ?? ""}
      disabled={disabled}
    >
      <ComboboxChips ref={anchor}>
        <ComboboxValue>
          {(values: string[]) => (
            <Fragment>
              {values.map((v) => (
                <ComboboxChip
                  key={v}
                  showRemove={!disabled}
                  removeLabel={`Quitar a ${names.get(v)}`}
                >
                  {names.get(v)}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                aria-label={rest["aria-label"]}
                placeholder={values.length === 0 ? "Nadie" : ""}
              />
            </Fragment>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No hay más participantes.</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {names.get(item)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
