import { vi } from 'vitest'

/** One answer from the fake API: a status and a JSON body (none for 204). */
export type Reply = { status: number; body?: unknown }

/** A request the page made, as the fake API saw it. */
export type Call = { method: string; path: string; body: unknown }

type Handler = Reply | ((call: Call) => Reply)

/** A posting's match, unless a test says otherwise: waiting, and not changing. */
const NO_EXPERIENCE: Reply = {
  status: 200,
  body: { match: { status: 'waiting', waitingFor: 'experience' } },
}

/**
 * Replaces `fetch` with a fake JobPilot API, so a test drives the real app
 * against answers it chooses. Routes are keyed "METHOD /api/path". Asking who
 * is signed in answers "nobody", and the Experience and job posting lists are empty, no AI key is saved, unless the
 * test says otherwise; anything else not listed fails the test.
 *
 *   const api = fakeApi({ 'POST /api/auth/login': { status: 200, body: { user } } })
 *   …
 *   expect(api.calls).toContainEqual({ method: 'POST', path: '/api/auth/login', body: {…} })
 */
export function fakeApi(routes: Record<string, Handler> = {}) {
  const calls: Call[] = []
  const all: Record<string, Handler> = {
    'GET /api/auth/session': { status: 200, body: { user: null } },
    'GET /api/experience/documents': { status: 200, body: { documents: [] } },
    'GET /api/postings': { status: 200, body: { postings: [] } },
    'GET /api/account/ai-key': { status: 200, body: { configured: false } },
    ...routes,
  }
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = String(input)
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    const call = { method, path, body }
    calls.push(call)
    const handler =
      all[`${method} ${path}`] ??
      (method === 'GET' && /^\/api\/postings\/\d+\/match$/.test(path) ? NO_EXPERIENCE : undefined)
    if (!handler) throw new Error(`fake API: no route for ${method} ${path}`)
    const reply = typeof handler === 'function' ? handler(call) : handler
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetch)
  return { calls, fetch }
}

/** The API's answer for a signed-in user. */
export const signedInAs = (email: string): Reply => ({ status: 200, body: { user: { email } } })

/** The API's error shape. */
export const apiError = (status: number, code: string, error: string): Reply => ({
  status,
  body: { error, code },
})
