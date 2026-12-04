import Page from '../components/Page'
import DemoSlot from './landing/DemoSlot'
import FinalCta from './landing/FinalCta'
import Hero from './landing/Hero'
import HowItsBuilt from './landing/HowItsBuilt'
import HowItWorks from './landing/HowItWorks'
import Trust from './landing/Trust'

/** The sections, in the order of spec #1. Copy: docs/design/README.md. */
export default function LandingPage() {
  return (
    <Page title="JobPilot">
      <Hero />
      <DemoSlot />
      <HowItWorks />
      <Trust />
      <HowItsBuilt />
      <FinalCta />
    </Page>
  )
}
