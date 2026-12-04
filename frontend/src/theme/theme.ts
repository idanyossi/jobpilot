import { useSyncExternalStore } from 'react'

/*
 * The theme choice. "system" is the absence of a choice: nothing is stored and
 * <html> has no data-theme, so CSS follows prefers-color-scheme (index.css).
 *
 * The inline script in index.html applies a stored choice before first paint.
 * It repeats STORAGE_KEY and the two values: change them together.
 */
const STORAGE_KEY = 'theme'

export type ThemeChoice = 'light' | 'dark' | 'system'

// Kept in memory too, so a choice still works when storage is blocked.
let current: ThemeChoice = 'system'
const listeners = new Set<() => void>()

function storedChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

function store(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Blocked storage: the choice lasts until the page is closed.
  }
}

// A data attribute, not an inline style: the production build's light-dark()
// polyfill only sees color-scheme set by a stylesheet rule.
function paint(choice: ThemeChoice) {
  const { dataset } = document.documentElement
  if (choice === 'system') delete dataset.theme
  else dataset.theme = choice
}

function setCurrent(choice: ThemeChoice) {
  current = choice
  listeners.forEach((listener) => listener())
}

/** Applies the remembered choice. The app calls this once, when it starts. */
export function restoreTheme() {
  setCurrent(storedChoice())
  paint(current)
}

/** Applies and remembers a choice the user just made. */
export function chooseTheme(choice: ThemeChoice) {
  store(choice)
  setCurrent(choice)

  // Cross-fade where the browser can (index.css times it with duration-base,
  // which is 0 under reduced motion). Elsewhere the theme switches at once.
  if (!document.startViewTransition) return paint(choice)
  // A skipped transition (hidden tab, a second quick change) still paints.
  document.startViewTransition(() => paint(current)).ready.catch(() => {})
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export type Theme = 'light' | 'dark'

// Not in jsdom, hence the `?.`: there the system theme counts as light.
const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)')

function systemTheme(): Theme {
  return systemDark()?.matches ? 'dark' : 'light'
}

function shownTheme(): Theme {
  return current === 'system' ? systemTheme() : current
}

function subscribeShown(listener: () => void) {
  const unsubscribe = subscribe(listener)
  const query = systemDark()
  query?.addEventListener('change', listener)
  return () => {
    unsubscribe()
    query?.removeEventListener('change', listener)
  }
}

/** The theme on screen now, whether chosen or the system's. */
export function useShownTheme() {
  return useSyncExternalStore(subscribeShown, shownTheme)
}

/**
 * Switches between light and dark. Landing on the system's own theme drops the
 * override, so the page follows the system again.
 */
export function flipTheme() {
  const next: Theme = shownTheme() === 'dark' ? 'light' : 'dark'
  chooseTheme(next === systemTheme() ? 'system' : next)
}
