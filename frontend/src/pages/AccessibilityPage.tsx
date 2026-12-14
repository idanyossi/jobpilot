import { ACCESSIBILITY_ROUTES, COORDINATOR, LAST_UPDATED } from './legal/legal'
import LegalPage from './legal/LegalPage'

/** The English accessibility statement. The Hebrew one says the same; change them together. */
export default function AccessibilityPage() {
  return (
    <LegalPage
      updated={LAST_UPDATED.accessibility}
      heading="Accessibility statement"
      title="Accessibility statement – JobPilot"
      translation={{ to: ACCESSIBILITY_ROUTES.he, lang: 'he', label: 'הצהרת הנגישות בעברית' }}
    >
      <p>
        JobPilot is built to be usable by everyone, including people who use a screen reader, a
        keyboard alone, magnification or voice control. This statement says how accessible the site
        is today and how to report a problem.
      </p>

      <h2>Conformance</h2>
      <p>
        The target is level AA of the Web Content Accessibility Guidelines (WCAG) 2.2. Meeting it
        also meets Israeli Standard IS 5568, which the Equal Rights for Persons with Disabilities
        (Service Accessibility Adjustments) Regulations, 5773-2013, apply to websites. IS 5568 is
        based on WCAG 2.0 and 2.1 at level AA.
      </p>
      <p>
        The checks below pass on every page, but the site hasn’t yet been audited by an outside
        accessibility expert.
      </p>

      <h2>What’s been done</h2>
      <ul>
        <li>
          Every page works with a keyboard alone, with a visible focus ring and a link to skip
          straight to the content.
        </li>
        <li>Text and controls meet AA contrast in both the light and the dark theme.</li>
        <li>Pages fit a 375 px wide screen and 200% zoom without scrolling sideways.</li>
        <li>Animation stops when your system asks for reduced motion.</li>
        <li>
          Headings, page regions, lists and form labels use standard HTML, so assistive technology
          can find its way around them.
        </li>
        <li>
          The architecture diagram has a text description, and the demo announces each new match
          score.
        </li>
        <li>There is no accessibility overlay widget.</li>
      </ul>

      <h2>How it’s tested</h2>
      <p>
        Every change is checked automatically before it reaches the site: an axe scan against WCAG
        2.2 AA (in Chromium), a keyboard pass through every page (in Chromium and Firefox), and a
        check that every page fits 375 px (also in WebKit).
      </p>

      <h2>Known limitations</h2>
      <ul>
        <li>
          The site hasn’t been tested with screen readers (NVDA, JAWS, VoiceOver, TalkBack) or by
          people with disabilities.
        </li>
        <li>
          Only this statement is in Hebrew. The rest of the site is in English, including the header
          and footer of the Hebrew statement.
        </li>
        <li>
          Automated checks find only some problems, and no expert has checked the site by hand yet.
        </li>
        <li>
          Accounts and the product itself are still being built. They’ll be checked against the same
          target.
        </li>
      </ul>

      <h2>Report a problem</h2>
      <p>
        If something on the site is hard to use, or you need its content in another format, contact
        the accessibility coordinator:
      </p>
      <ul>
        <li>Name: {COORDINATOR.name}</li>
        <li>
          Phone: <a href={`tel:${COORDINATOR.phoneLink}`}>{COORDINATOR.phone}</a>
        </li>
        <li>
          Email: <a href={`mailto:${COORDINATOR.email}`}>{COORDINATOR.email}</a>
        </li>
      </ul>
      <p>
        Say which page it was, what happened, and which browser and assistive technology you use.
      </p>
    </LegalPage>
  )
}
