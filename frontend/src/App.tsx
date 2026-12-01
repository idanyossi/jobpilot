import { useEffect, useState } from 'react'
import { api, type Health } from './api'

type State =
  { kind: 'loading' } | { kind: 'ok'; health: Health } | { kind: 'error'; message: string }

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    api<Health>('/health')
      .then((health) => setState({ kind: 'ok', health }))
      .catch((err: Error) => setState({ kind: 'error', message: err.message }))
  }, [])

  return (
    <main className="shell">
      <header>
        <h1>JobPilot</h1>
        <img src="/favicon.svg" />
        <p className="tagline">Match jobs to your real experience. Track every application.</p>
      </header>

      <section className="card">
        <h2>System status</h2>
        {state.kind === 'loading' && <p>Checking API…</p>}
        {state.kind === 'ok' && (
          <p>
            API:{' '}
            <strong className={state.health.status === 'ok' ? 'good' : 'bad'}>
              {state.health.status}
            </strong>
          </p>
        )}
        {state.kind === 'error' && (
          <p>
            API: <strong className="bad">unreachable</strong> ({state.message}). Is the Go server
            running on :8080?
          </p>
        )}
      </section>
    </main>
  )
}
