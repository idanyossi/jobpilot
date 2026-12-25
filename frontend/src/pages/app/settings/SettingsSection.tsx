import { useId, type ReactNode } from 'react'

/**
 * One block of the Settings page: a heading and what belongs under it. Every
 * setting is a section, so a new one (an AI key, say) is one more of these in
 * SettingsPage.
 */
export default function SettingsSection({
  heading,
  children,
}: {
  heading: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-h3">
        {heading}
      </h2>
      {children}
    </section>
  )
}
