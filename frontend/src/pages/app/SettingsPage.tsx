import { CONTACT_EMAIL } from '../legal/legal'
import AppPage from './AppPage'

/** A placeholder until changing the password and deleting the account arrive (#56). */
export default function SettingsPage() {
  return (
    <AppPage heading="Settings">
      <p className="mt-6 max-w-prose">
        Changing your password and deleting your account come in a later update. Until then, write
        to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and the author will do it for
        you.
      </p>
    </AppPage>
  )
}
