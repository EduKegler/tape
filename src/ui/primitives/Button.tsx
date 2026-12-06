import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentProps } from 'react'

const classes = {
  primary:
    'rounded-md bg-ink font-medium text-ink-contrast disabled:bg-raised disabled:text-level2 disabled:inset-ring disabled:inset-ring-rule aria-disabled:bg-raised aria-disabled:text-level2 aria-disabled:inset-ring aria-disabled:inset-ring-rule',
  secondary:
    'rounded-md bg-raised font-medium text-level1 hover:bg-level1/12 disabled:opacity-40 aria-disabled:opacity-40 data-popup-open:bg-level1/12',
  outline:
    'rounded-md border border-rule font-medium text-level2 hover:text-level1 disabled:opacity-40 aria-disabled:opacity-40',
  'secondary-raised': 'rounded-md bg-option font-medium text-level1 hover:bg-option-hover disabled:opacity-40',
  buy: 'min-h-11 rounded-md bg-bid py-1.5 text-lg font-semibold text-ink-contrast disabled:bg-raised disabled:text-level2 disabled:inset-ring disabled:inset-ring-rule aria-disabled:bg-raised aria-disabled:text-level2 aria-disabled:inset-ring aria-disabled:inset-ring-rule',
  sell: 'min-h-11 rounded-md bg-ask py-1.5 text-lg font-semibold text-ink-contrast disabled:bg-raised disabled:text-level2 disabled:inset-ring disabled:inset-ring-rule aria-disabled:bg-raised aria-disabled:text-level2 aria-disabled:inset-ring aria-disabled:inset-ring-rule',
  bid: 'rounded-md bg-bid font-medium text-ink-contrast disabled:bg-raised disabled:text-level2 disabled:inset-ring disabled:inset-ring-rule aria-disabled:bg-raised aria-disabled:text-level2 aria-disabled:inset-ring aria-disabled:inset-ring-rule',
  ask: 'rounded-md bg-ask font-medium text-ink-contrast disabled:bg-raised disabled:text-level2 disabled:inset-ring disabled:inset-ring-rule aria-disabled:bg-raised aria-disabled:text-level2 aria-disabled:inset-ring aria-disabled:inset-ring-rule',
  quiet: '-mt-3 pt-3 text-level3 hover:text-level1 disabled:opacity-40 aria-disabled:opacity-40',
  'quiet-split': '-mt-1 -mb-1.5 pt-1 pb-1.5 text-level3 hover:text-level1 disabled:opacity-40 aria-disabled:opacity-40',
  action: 'text-sm font-medium text-level1 hover:text-level2 disabled:opacity-40',
  inline: 'font-medium text-level1 hover:text-level2 disabled:opacity-40',
  link: 'text-level1 underline underline-offset-2 disabled:opacity-40',
  toggle:
    'h-6 px-1 text-base font-medium whitespace-nowrap text-level3 hover:text-level1 aria-checked:text-level1 aria-checked:inset-shadow-selected aria-pressed:text-level1 aria-pressed:inset-shadow-selected',
  pill: 'h-8 rounded-sm px-3 text-sm font-medium whitespace-nowrap text-level3 hover:text-level1 aria-checked:bg-raised aria-checked:text-level1 aria-checked:inset-shadow-selected aria-pressed:bg-raised aria-pressed:text-level1 aria-pressed:inset-shadow-selected',
  chip: 'h-6 rounded-sm px-2 text-sm font-medium whitespace-nowrap text-level3 hover:text-level1 aria-checked:bg-raised aria-checked:text-level1 aria-checked:inset-shadow-selected aria-pressed:bg-raised aria-pressed:text-level1 aria-pressed:inset-shadow-selected aria-selected:bg-raised aria-selected:text-level1 aria-selected:inset-shadow-selected',
  tab: 'text-base font-medium whitespace-nowrap text-level3 hover:text-level1 focus-visible:-outline-offset-2! aria-checked:text-level1 aria-checked:inset-shadow-selected aria-pressed:text-level1 aria-pressed:inset-shadow-selected',
  'side-buy':
    'h-8 rounded-md text-base font-semibold capitalize not-aria-pressed:text-level2 not-aria-pressed:hover:text-level1 aria-pressed:bg-bid aria-pressed:text-ink-contrast',
  'side-sell':
    'h-8 rounded-md text-base font-semibold capitalize not-aria-pressed:text-level2 not-aria-pressed:hover:text-level1 aria-pressed:bg-ask aria-pressed:text-ink-contrast',
  option:
    'group relative flex h-15 w-full items-center gap-3 overflow-hidden rounded-lg bg-option px-3 text-left after:pointer-events-none after:absolute after:inset-0 after:-translate-x-full after:bg-linear-100 after:from-transparent after:from-30% after:via-accent/10 after:to-transparent after:to-70% hover:bg-option-hover hover:after:translate-x-full motion-safe:transition-colors motion-safe:hover:after:transition-transform motion-safe:hover:after:duration-sheen motion-safe:hover:after:ease-out',
  row: 'text-left text-level2 hover:bg-level1/5 focus-visible:-outline-offset-2! aria-current:text-level1',
}

const sizes = {
  sm: 'h-6 px-2.5 text-sm',
  md: 'h-8 px-3 text-sm',
  lg: 'h-10 px-3 text-base',
  tall: 'h-9 px-3 text-base',
}

type SizedLook = 'primary' | 'secondary' | 'secondary-raised' | 'outline' | 'bid' | 'ask'
type Look =
  { look: SizedLook; size: keyof typeof sizes } | { look: Exclude<keyof typeof classes, SizedLook>; size?: never }

export function Button({
  look,
  size,
  className,
  focusableWhenDisabled,
  ...props
}: Omit<ComponentProps<'button'>, 'className'> & Look & { className?: string; focusableWhenDisabled?: boolean }) {
  const own = size ? `${classes[look]} ${sizes[size]}` : classes[look]
  const all = className ? `${own} ${className}` : own
  return look === 'row' ? (
    <button type="button" {...props} className={all} />
  ) : (
    <BaseButton {...props} focusableWhenDisabled={focusableWhenDisabled} className={all} />
  )
}
