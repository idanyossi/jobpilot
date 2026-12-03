import { useId } from 'react'
import { chooseTheme, useThemeChoice, type ThemeChoice } from '../theme/theme'

/**
 * Light / Dark / System, as a native <select> in a pill: the browser provides
 * the keyboard behaviour and announces the label and the current choice.
 * Below `sm` only the icon shows; the select lies over it, fully transparent,
 * so a tap still opens the native picker.
 */
export default function ThemeToggle() {
  const id = useId()
  const choice = useThemeChoice()

  return (
    <div className="relative inline-flex min-h-12 min-w-12 rounded-full border border-rule bg-sheet text-ink outline-pen outline-offset-2 max-sm:has-focus-visible:outline-2">
      <label htmlFor={id} className="sr-only">
        Theme
      </label>
      <select
        id={id}
        value={choice}
        onChange={(event) => chooseTheme(event.target.value as ThemeChoice)}
        className="cursor-pointer appearance-none rounded-full bg-sheet text-small font-bold text-ink max-sm:absolute max-sm:inset-0 max-sm:opacity-0 sm:ps-12 sm:pe-4"
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </select>
      <ContrastIcon />
    </div>
  )
}

/** A half-filled circle. Decorative: the select carries the name. */
function ContrastIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="pointer-events-none absolute inset-y-0 start-3 my-auto size-6"
    >
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
    </svg>
  )
}
