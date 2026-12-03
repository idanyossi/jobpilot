import { screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { renderApp } from '../test/render-app'

const root = document.documentElement

// jsdom keeps <html> between tests; a real page load starts without the choice.
afterEach(() => root.removeAttribute('data-theme'))

const toggle = () => screen.getByRole('combobox', { name: 'Theme' })

test('a first-time visitor follows the system theme', () => {
  renderApp('/')

  expect(toggle()).toHaveDisplayValue('System')
  expect(
    within(toggle())
      .getAllByRole('option')
      .map((o) => o.textContent),
  ).toEqual(['Light', 'Dark', 'System'])
  // No override, so the stylesheet's prefers-color-scheme default applies.
  expect(root).not.toHaveAttribute('data-theme')
  expect(localStorage).toHaveLength(0)
})

test.each([
  ['Light', 'light'],
  ['Dark', 'dark'],
])('choosing %s applies it at once, without a cookie', async (label, value) => {
  const { user } = renderApp('/')

  await user.selectOptions(toggle(), label)

  expect(toggle()).toHaveDisplayValue(label)
  expect(root).toHaveAttribute('data-theme', value)
  expect(localStorage.getItem('theme')).toBe(value)
  expect(document.cookie).toBe('')
})

test('a manual choice is remembered on the next visit', async () => {
  const first = renderApp('/')
  await first.user.selectOptions(toggle(), 'Dark')
  first.unmount()
  root.removeAttribute('data-theme')

  renderApp('/privacy')

  expect(toggle()).toHaveDisplayValue('Dark')
  expect(root).toHaveAttribute('data-theme', 'dark')
})

test('choosing System again removes the override for good', async () => {
  const first = renderApp('/')
  await first.user.selectOptions(toggle(), 'Dark')
  await first.user.selectOptions(toggle(), 'System')

  expect(root).not.toHaveAttribute('data-theme')
  expect(localStorage).toHaveLength(0)

  first.unmount()
  renderApp('/')
  expect(toggle()).toHaveDisplayValue('System')
})

test('the choice still applies when the browser blocks storage', async () => {
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError')
  }
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)
  const { user } = renderApp('/')

  await user.selectOptions(toggle(), 'Dark')

  expect(toggle()).toHaveDisplayValue('Dark')
  expect(root).toHaveAttribute('data-theme', 'dark')
})

test('every theme toggle on a page shows the same choice', async () => {
  const { user } = renderApp('/style-guide')
  const toggles = screen.getAllByRole('combobox', { name: 'Theme' })
  expect(toggles).toHaveLength(2)

  await user.selectOptions(toggles[1], 'Light')

  expect(toggles[0]).toHaveDisplayValue('Light')
  expect(toggles[1]).toHaveDisplayValue('Light')
})
