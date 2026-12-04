import { screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { renderApp } from './test/render-app'

beforeEach(() => {
  // Wrong values up front, so each test proves the page set them itself.
  document.title = 'unset'
  document.documentElement.lang = 'xx'
  document.documentElement.dir = 'rtl'
})

function expectDocument(title: string) {
  expect(document.title).toBe(title)
  expect(document.documentElement).toHaveAttribute('lang', 'en')
  expect(document.documentElement).toHaveAttribute('dir', 'ltr')
}

test.each([
  ['/', 'Know why a job fits you, line by line.', 'JobPilot'],
  ['/signup', 'Sign up', 'Sign up – JobPilot'],
  ['/login', 'Log in', 'Log in – JobPilot'],
  ['/privacy', 'Privacy policy', 'Privacy policy – JobPilot'],
  ['/terms', 'Terms of use', 'Terms of use – JobPilot'],
  ['/accessibility', 'Accessibility statement', 'Accessibility statement – JobPilot'],
  ['/style-guide', 'Style guide', 'Style guide – JobPilot'],
])('%s renders the %s page', (url, heading, title) => {
  renderApp(url)

  expect(screen.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  expectDocument(title)
})

test('/he/accessibility renders the Hebrew statement, right to left', () => {
  renderApp('/he/accessibility')

  expect(screen.getByRole('heading', { level: 1, name: 'הצהרת נגישות' })).toBeVisible()
  expect(document.title).toBe('הצהרת נגישות – JobPilot')
  expect(document.documentElement).toHaveAttribute('lang', 'he')
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  // The English header and footer say so.
  expect(screen.getByRole('banner')).toHaveAttribute('lang', 'en')
  expect(screen.getByRole('contentinfo')).toHaveAttribute('dir', 'ltr')
})

test('an unknown path renders the 404 page, whose link leads home', async () => {
  const { user } = renderApp('/no/such/page')

  expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  expectDocument('Page not found – JobPilot')

  await user.click(screen.getByRole('link', { name: 'Go to the home page' }))

  expect(screen.getByRole('heading', { level: 1, name: /^Know why a job fits/ })).toBeVisible()
  expect(window.location.pathname).toBe('/')
  expectDocument('JobPilot')
})

test('outside development, /style-guide is a 404', () => {
  vi.stubEnv('DEV', false)

  renderApp('/style-guide')

  expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
})
