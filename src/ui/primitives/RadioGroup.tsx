import { Radio } from '@base-ui/react/radio'
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group'
import { Button } from './Button'

export function RadioGroup<T extends string>({
  value,
  options,
  onChange,
  label,
  look,
  className,
}: {
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  label: string
  look: 'toggle' | 'pill' | 'chip' | 'tab'
  className: string
}) {
  return (
    <BaseRadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        const picked = options.find((option) => option.value === next)
        if (picked) onChange(picked.value)
      }}
      className={className}
    >
      {options.map((option) => (
        <Radio.Root key={option.value} value={option.value} nativeButton render={<Button look={look} />}>
          {option.label}
        </Radio.Root>
      ))}
    </BaseRadioGroup>
  )
}
