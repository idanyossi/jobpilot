// Thin typed wrapper around fetch for the JobPilot API.

export class ApiError extends Error {
  status: number
  /** The API's machine-readable error code, such as "invalid_credentials". */
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Said for a 429 that arrives without the API's own sentence (say, from a proxy). */
export const TOO_MANY_ATTEMPTS = 'Too many attempts. Try again in a few minutes.'

/**
 * Calls `/api{path}` with the session cookie and returns the JSON answer. A
 * non-2xx answer throws an ApiError carrying the API's `error` sentence and
 * `code`; a network failure throws fetch's TypeError.
 */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const fallback = res.status === 429 ? TOO_MANY_ATTEMPTS : res.statusText
    throw new ApiError(res.status, body?.error ?? fallback, body?.code)
  }
  return body as T
}
