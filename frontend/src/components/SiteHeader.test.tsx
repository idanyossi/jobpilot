import { act, screen, within } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { renderApp } from '../test/render-app'

// jsdom has no IntersectionObserver. This one lets a test say which section
// has come into view or left it, as scrolling would.
const observers = new Set<FakeIntersectionObserver>()

class FakeIntersectionObserver {
  targets = new Set<Element>()
  callback: IntersectionObserverCallback
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    // As browsers do: a margin like "--1px" is refused.
    if (options?.rootMargin?.includes('--')) throw new SyntaxError('Invalid rootMargin')
    this.callback = callback
    observers.add(this)
  }
  observe(target: Element) {
    this.targets.add(target)
  }
  unobserve(target: Element) {
    this.targets.delete(target)
  }
  disconnect() {
    this.targets.clear()
    observers.delete(this)
  }
}

/** The section named by its heading scrolls into view, or out of it. */
function scroll(heading: string, isIntersecting: boolean) {
  const target = screen.getByRole('region', { name: heading })
  act(() => {
    for (const observer of observers) {
      if (!observer.targets.has(target)) continue
      const entry = { target, isIntersecting } as unknown as IntersectionObserverEntry
      observer.callback([entry], observer as unknown as IntersectionObserver)
    }
  })
}

beforeEach(() => {
  observers.clear()
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})

/** The header links marked as the reader's location. */
function marked() {
  const nav = within(screen.getByRole('banner')).getByRole('navigation', { name: 'Landing page' })
  return within(nav)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'location')
    .map((link) => link.textContent)
}

test('the header marks the landing section in view', () => {
  renderApp('/')
  expect(marked()).toEqual([])

  scroll('What JobPilot does for you', true)
  expect(marked()).toEqual(['How it works'])

  // Between the two, in a section the header doesn't link to.
  scroll('What JobPilot does for you', false)
  expect(marked()).toEqual([])

  scroll('How it’s built', true)
  expect(marked()).toEqual(['How it’s built'])

  scroll('How it’s built', false)
  expect(marked()).toEqual([])
})

test('leaving the landing page drops the marker, and coming back watches again', async () => {
  const { user } = renderApp('/')
  scroll('What JobPilot does for you', true)

  await user.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Privacy' }))
  expect(marked()).toEqual([])

  await user.click(within(screen.getByRole('banner')).getByRole('link', { name: 'JobPilot' }))
  scroll('How it’s built', true)
  expect(marked()).toEqual(['How it’s built'])
})

test('a window with no height, such as a background frame, still shows the page', () => {
  vi.stubGlobal('innerHeight', 0)

  renderApp('/')

  expect(screen.getByRole('heading', { level: 1 })).toBeVisible()
})
