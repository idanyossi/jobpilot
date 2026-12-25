import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { api } from '../api'
import { SessionContext, type Session, type SessionCheck, type User } from './session'

/** Asks the API once who is signed in, and shares the answer with the app. */
export default function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'checking' })

  useEffect(() => {
    let ignore = false
    api<SessionCheck>('/auth/session').then(
      ({ user }) => {
        if (!ignore) setSession(user ? { status: 'signed-in', user } : { status: 'signed-out' })
      },
      // Signed out, or the API can't be reached: either way, no session.
      () => {
        if (!ignore) setSession({ status: 'signed-out' })
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  const signedIn = useCallback((user: User) => setSession({ status: 'signed-in', user }), [])
  // Remembers the page view the reader logged out from (its location key),
  // so the guard sends that one view home; any later visit to the app asks
  // for login as usual.
  const { key } = useLocation()
  const logOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' })
    setSession({ status: 'signed-out', loggedOutAt: key })
  }, [key])

  const deleted = useCallback(
    () => setSession({ status: 'signed-out', loggedOutAt: key, accountDeleted: true }),
    [key],
  )

  return (
    <SessionContext.Provider value={{ session, signedIn, logOut, deleted }}>
      {children}
    </SessionContext.Provider>
  )
}
