import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from './test/render-app'

test('the home page shows the JobPilot heading', () => {
  renderApp('/')

  expect(screen.getByRole('heading', { level: 1, name: 'JobPilot' })).toBeVisible()
})
