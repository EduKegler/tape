import { Select as BaseSelect } from '@base-ui/react/select'
import { selectLooks } from './Select'

/**
 * A select whose value changes only when the trader picks an option from its open list, for a choice that acts at
 * once, such as asking the wallet to switch networks.
 */
export function MenuSelect<T extends number | string>({
  label,
  value,
  placeholder,
  options,
  onPick,
}: {
  label: string
  value: T | null
  placeholder: string
  options: readonly { value: T; label: string }[]
  onPick: (value: T) => void
}) {
  return (
    <BaseSelect.Root
      value={value}
      items={options}
      onValueChange={(next, details) => {
        // Base UI's typeahead on the closed trigger commits a value with no list open; only a picked item counts.
        if (details.reason !== 'item-press') return
        const picked = options.find((option) => option.value === next)
        if (picked) onPick(picked.value)
      }}
    >
      <BaseSelect.Trigger
        aria-label={label}
        className={`relative inline-grid items-center text-left text-level1 ${selectLooks.md}`}
      >
        <BaseSelect.Value placeholder={placeholder} className="col-start-1 row-start-1 whitespace-nowrap" />
        {[placeholder, ...options.map((option) => option.label)].map((text) => (
          <span key={text} aria-hidden className="invisible col-start-1 row-start-1 whitespace-nowrap">
            {text}
          </span>
        ))}
        <BaseSelect.Icon className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-level3">
          <svg aria-hidden viewBox="0 0 8 5" className="block size-2 fill-current">
            <path d="M0 0h8L4 5Z" />
          </svg>
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner className="z-dialog" sideOffset={4} align="start" alignItemWithTrigger={false}>
          <BaseSelect.Popup className="max-w-(--available-width) rounded-md border border-rule bg-raised py-1 text-base text-level1">
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  className="cursor-pointer px-2 py-1 select-none data-highlighted:bg-level1/8"
                >
                  <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}
