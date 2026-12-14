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
    throw new ApiError(res.status, body?.error ?? res.statusText, body?.code)
  }
  return body as T
}
