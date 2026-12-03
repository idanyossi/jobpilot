import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from '../test/render-app'

test.each([
  '/',
  '/signup',
  '/login',
  '/privacy',
  '/terms',
  '/accessibility',
  '/style-guide',
  '/nope',
])('%s renders inside the shared layout', (url) => {
  const { container } = renderApp(url)

  const skip = screen.getByRole('link', { name: 'Skip to content' })
  expect(container.querySelector('a[href], button, select, input')).toBe(skip)
  expect(skip).toHaveAttribute('href', '#main')
  expect(screen.getByRole('main')).toHaveAttribute('id', 'main')

  // The style guide also shows a header and footer as samples; the layout's
  // own are the first and last on the page.
  const header = within(screen.getAllByRole('banner')[0])
  expect(header.getByRole('combobox', { name: 'Theme' })).toBeVisible()
  expect(header.getByRole('link', { name: 'JobPilot' })).toHaveAttribute('href', '/')

  const footer = within(screen.getAllByRole('contentinfo').at(-1)!)
  const legal = within(footer.getByRole('navigation', { name: 'Legal' }))
  expect(legal.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
  expect(legal.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
  expect(legal.getByRole('link', { name: 'Accessibility' })).toHaveAttribute(
    'href',
    '/accessibility',
  )
  expect(footer.getByText('Built by')).toBeVisible()
  expect(footer.getByRole('link', { name: 'GitHub' }).getAttribute('href')).toMatch(
    /^https:\/\/github\.com\//,
  )
  expect(footer.getByRole('link', { name: 'LinkedIn' }).getAttribute('href')).toMatch(
    /^https:\/\/www\.linkedin\.com\//,
  )
})

test('following a link starts the new page at the top, with focus on main', async () => {
  const { user } = renderApp('/')
  // A first page load leaves focus alone.
  expect(document.body).toHaveFocus()
  document.documentElement.scrollTop = 500

  await user.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Privacy' }))

  expect(screen.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible()
  expect(screen.getByRole('main')).toHaveFocus()
  expect(document.documentElement.scrollTop).toBe(0)
})
