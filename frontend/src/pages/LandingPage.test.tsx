import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from '../test/render-app'

const main = () => within(screen.getByRole('main'))

test('the sections follow the spec’s order, under one h1', () => {
  renderApp('/')

  const headings = main()
    .getAllByRole('heading')
    .map((heading) => `${heading.tagName} ${heading.textContent}`)
  expect(headings).toEqual([
    'H1 Know why a job fits you, line by line.',
    'H2 Try it on a sample resume',
    'H2 What JobPilot does for you',
    'H3 Decide where to apply',
    'H3 Tailor your resume',
    'H3 Track every application',
    'H2 Your data stays yours',
    'H3 Your own AI key, encrypted',
    'H3 Gmail, read-only',
    'H3 Nothing invented',
    'H2 How it’s built',
    'H2 Apply where you fit, with proof.',
  ])
  expect(main().getByText('The demo isn’t built yet.')).toBeVisible()
})

test.each([0, 1])('sign-up call to action %i leads to the signup page', async (index) => {
  const { user } = renderApp('/')
  const actions = main().getAllByRole('link', { name: 'Sign up' })
  expect(actions).toHaveLength(2)

  await user.click(actions[index])

  expect(screen.getByRole('heading', { level: 1, name: 'Sign up' })).toBeVisible()
})

test('how it’s built describes its diagram, lists the stack and links the source', () => {
  renderApp('/')
  const section = within(main().getByRole('region', { name: 'How it’s built' }))

  // jsdom applies no CSS, so it sees both the wide and the tall drawing.
  for (const diagram of section.getAllByRole('img')) {
    expect(diagram).toHaveAccessibleName(/the browser calls the API.*in progress.*Postgres/)
  }
  expect(
    within(section.getByRole('list', { name: 'Stack' })).getAllByRole('listitem'),
  ).toHaveLength(5)
  expect(section.getByRole('link', { name: 'Read the source on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/idanyossi/jobpilot',
  )
})

test.each([
  ['Try the demo', 'Try it on a sample resume'],
  ['How it works', 'What JobPilot does for you'],
])('the "%s" link in the page moves focus to its section', async (link, section) => {
  const { user } = renderApp('/')

  await user.click(screen.getAllByRole('link', { name: link })[0])

  expect(screen.getByRole('region', { name: section })).toHaveFocus()
})

test('a section link on another page opens the landing page at that section', async () => {
  const { user } = renderApp('/privacy')

  await user.click(
    within(screen.getByRole('contentinfo')).getByRole('link', { name: 'How it works' }),
  )

  expect(window.location.pathname).toBe('/')
  expect(screen.getByRole('region', { name: 'What JobPilot does for you' })).toHaveFocus()
})
