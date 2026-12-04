import { flipTheme, useShownTheme } from '../theme/theme'
import { MoonIcon, SunIcon } from './icons'

/**
 * One button that flips light and dark. It shows where it goes (a moon on a
 * light page, a sun on a dark one) and its name says the same. 32 px to look
 * at; the `after` box makes the tap target 44 px and more.
 */
export default function ThemeToggle() {
  const next = useShownTheme() === 'dark' ? 'light' : 'dark'
  const name = `Switch to ${next} theme`
  const Icon = next === 'dark' ? MoonIcon : SunIcon

  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      onClick={flipTheme}
      className="relative inline-grid size-8 cursor-pointer place-items-center rounded-full border border-rule text-ink transition-colors after:absolute after:-inset-2 after:content-[''] hover:border-pen hover:text-pen"
    >
      <Icon />
    </button>
  )
}
