import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import Page from './Page'

test('a page can declare a right-to-left language', () => {
  render(
    <Page title="הצהרת נגישות" lang="he" dir="rtl">
      <h1>הצהרת נגישות</h1>
    </Page>,
  )

  expect(document.title).toBe('הצהרת נגישות')
  expect(document.documentElement).toHaveAttribute('lang', 'he')
  expect(document.documentElement).toHaveAttribute('dir', 'rtl')
})
