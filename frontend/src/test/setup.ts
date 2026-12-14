// Runs before every test file (see vitest.config.ts).
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

beforeEach(() => {
  // Tests never reach a real network. A test that needs an API response
  // stubs fetch itself with vi.stubGlobal('fetch', ...); the stub is undone
  // after the test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('Network is disabled in tests; stub fetch'))),
  )
})

// jsdom has <dialog> but not its methods: open and close it by its attribute,
// as a browser would (without the focus trap, which the e2e checks cover).
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.open) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

afterEach(() => {
  cleanup()
  // Each test starts as a first-time visitor. (Tests that run in the node
  // environment, like build-tests/, have no web storage.)
  if (typeof window !== 'undefined') {
    localStorage.clear()
    sessionStorage.clear()
  }
})
