import { ButtonLink } from '../../components/Button'
import TextLink from '../../components/TextLink'
import { REPO_URL } from '../../site'
import Section from './Section'

export default function FinalCta() {
  return (
    <Section id="sign-up" heading="Apply where you fit, with proof." headingClassName="text-cta">
      <p className="mt-4 max-w-lead text-lead">
        Accounts open soon. You can see the sign-up form now; nothing is stored yet.
      </p>
      <div className="mt-8 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-6">
        <ButtonLink to="/signup">Sign up</ButtonLink>
        <TextLink href={REPO_URL} variant="standalone">
          Read the source
        </TextLink>
      </div>
    </Section>
  )
}
