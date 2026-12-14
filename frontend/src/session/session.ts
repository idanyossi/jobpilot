import { createContext, useContext } from 'react'

/** The signed-in account, as the API describes it. */
export type User = { email: string }

/** What the API answers on signup and login. */
export type SessionResponse = { user: User }

/** What the API answers when asked who is signed in: null for nobody. */
export type SessionCheck = { user: User | null }

/**
 * Who is using the app. `checking` lasts until the first answer from the API.
 * The session itself is an HttpOnly cookie that JavaScript can't read, so
 * asking the API is the only way to know.
 */
export type Session =
  | { status: 'checking' }
  /** `loggedOutAt`: the location key of the page view the reader logged out from. */
  | { status: 'signed-out'; loggedOutAt?: string }
  | { status: 'signed-in'; user: User }

export type SessionValue = {
  session: Session
  /** After signup or login: the API has set the cookie. */
  signedIn: (user: User) => void
  /** Ends the session on the server, then here. The app's guard then leaves the app. */
  logOut: () => Promise<void>
}

/** Filled by SessionProvider. */
export const SessionContext = createContext<SessionValue | null>(null)

export function useSession(): SessionValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider above it')
  return value
}

/** Where login lands. */
export const APP_HOME = '/app/experience'

/**
 * Where to go after login: the app page the reader asked for, from `?next=`.
 * Only a path inside the app is followed. Anything else, such as
 * `//evil.example` or `https://…`, would make the login page an open redirect,
 * so it goes to the app's home instead.
 */
export function nextPath(search: string): string {
  const next = new URLSearchParams(search).get('next')
  if (next && /^\/app(?:[/?#]|$)/.test(next) && !next.includes('\\')) return next
  return APP_HOME
}
