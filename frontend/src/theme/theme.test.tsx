import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { renderApp } from '../test/render-app'

const root = document.documentElement

// jsdom keeps <html> between tests; a real page load starts without the choice.
afterEach(() => root.removeAttribute('data-theme'))

// jsdom has no matchMedia. This one lets a test set the system theme.
let systemDark = false
const listeners = new Set<() => void>()
beforeEach(() => {
  systemDark = false
  listeners.clear()
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return systemDark
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }))
})

const toDark = () => screen.getByRole('button', { name: 'Switch to dark theme' })
const toLight = () => screen.getByRole('button', { name: 'Switch to light theme' })

test('a first-time visitor follows the system theme', () => {
  renderApp('/')

  expect(toDark()).toBeVisible()
  // No override, so the stylesheet's prefers-color-scheme default applies.
  expect(root).not.toHaveAttribute('data-theme')
  expect(localStorage).toHaveLength(0)
})

test('the button offers the other theme when the system changes', () => {
  renderApp('/')

  act(() => {
    systemDark = true
    listeners.forEach((listener) => listener())
  })

  expect(toLight()).toBeVisible()
  expect(root).not.toHaveAttribute('data-theme')
})

test.each([
  [false, 'dark'],
  [true, 'light'],
])('one click leaves the system theme (system dark: %s), without a cookie', async (dark, value) => {
  systemDark = dark
  const { user } = renderApp('/')

  await user.click(dark ? toLight() : toDark())

  expect(root).toHaveAttribute('data-theme', value)
  expect(localStorage.getItem('theme')).toBe(value)
  expect(document.cookie).toBe('')
})

test('a manual choice is remembered on the next visit', async () => {
  const first = renderApp('/')
  await first.user.click(toDark())
  first.unmount()
  root.removeAttribute('data-theme')

  renderApp('/privacy')

  expect(toLight()).toBeVisible()
  expect(root).toHaveAttribute('data-theme', 'dark')
})

test('clicking back to the system theme removes the override', async () => {
  const { user } = renderApp('/')

  await user.click(toDark())
  await user.click(toLight())

  expect(root).not.toHaveAttribute('data-theme')
  expect(localStorage).toHaveLength(0)
})

test('the choice still applies when the browser blocks storage', async () => {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)
  const { user } = renderApp('/')

  await user.click(toDark())

  expect(toLight()).toBeVisible()
  expect(root).toHaveAttribute('data-theme', 'dark')
})

test('every theme toggle on a page stays in step', async () => {
  const { user } = renderApp('/style-guide')
  const toggles = screen.getAllByRole('button', { name: 'Switch to dark theme' })
  expect(toggles.length).toBeGreaterThan(1)

  await user.click(toggles[1])

  for (const each of toggles) expect(each).toHaveAccessibleName('Switch to light theme')
})
