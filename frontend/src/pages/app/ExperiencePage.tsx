import { useSession } from '../../session/session'
import AppPage from './AppPage'

/** Where login lands. A placeholder until Experience documents arrive (#58). */
export default function ExperiencePage() {
  const { session } = useSession()
  const email = session.status === 'signed-in' ? session.user.email : undefined

  return (
    <AppPage heading="Experience">
      <p className="mt-6 max-w-prose">
        You’re logged in as <strong className="break-all">{email}</strong>.
      </p>
      <p className="mt-4 max-w-prose">
        This is where your experience will live: your resumes and project write-ups, split into the
        lines JobPilot cites. Adding them comes in the next update.
      </p>
    </AppPage>
  )
}
