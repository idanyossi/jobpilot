import AppPage from './AppPage'
import AiKey from './settings/AiKey'
import ChangePassword from './settings/ChangePassword'
import DeleteAccount from './settings/DeleteAccount'
import SettingsSection from './settings/SettingsSection'

/**
 * The Settings page: one section per setting, each its own component. Add a
 * new one as another SettingsSection. Delete account stays last, as the
 * most serious.
 */
export default function SettingsPage() {
  return (
    <AppPage heading="Settings">
      <div className="mt-12 grid max-w-note gap-16">
        <SettingsSection heading="Change password">
          <ChangePassword />
        </SettingsSection>
        <SettingsSection heading="Your AI key">
          <AiKey />
        </SettingsSection>
        <SettingsSection heading="Delete account">
          <DeleteAccount />
        </SettingsSection>
      </div>
    </AppPage>
  )
}
