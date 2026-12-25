import Page from '../components/Page'
import AccountDeletedNotice from './landing/AccountDeletedNotice'
import Demo from './landing/Demo'
import FinalCta from './landing/FinalCta'
import Hero from './landing/Hero'
import HowItsBuilt from './landing/HowItsBuilt'
import HowItWorks from './landing/HowItWorks'
import Trust from './landing/Trust'

/** The sections, in the order of spec #1. Copy: docs/design/README.md. */
export default function LandingPage() {
  return (
    <Page title="JobPilot">
      <AccountDeletedNotice />
      <Hero />
      <Demo />
      <HowItWorks />
      <Trust />
      <HowItsBuilt />
      <FinalCta />
    </Page>
  )
}
