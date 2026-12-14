import { REPO_URL } from '../site'
import { CONTACT_EMAIL, LAST_UPDATED, OPERATOR } from './legal/legal'
import LegalPage from './legal/LegalPage'

export default function TermsPage() {
  return (
    <LegalPage heading="Terms of use" title="Terms of use – JobPilot" updated={LAST_UPDATED.terms}>
      <p>These terms apply to your use of the JobPilot website. By using it, you accept them.</p>

      <h2>Who runs JobPilot</h2>
      <p>
        JobPilot is run by {OPERATOR}, an individual developer in Israel. You can write to{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> about anything in these terms.
      </p>

      <h2>What JobPilot is today</h2>
      <p>
        JobPilot is in development. Accounts are open to invited emails only, and the Match demo
        uses made-up sample data. Tal Arbel and the companies in the demo are fictional, and any
        likeness to real people or companies is a coincidence. Nothing on the site is career, legal
        or financial advice.
      </p>

      <h2>Using the site</h2>
      <p>
        You may read the site and try the demo. Don’t disrupt it, try to break into it, or use it
        for anything unlawful.
      </p>

      <h2>The source code</h2>
      <p>
        JobPilot is open source under the MIT licence, and its code is published on{' '}
        <a href={REPO_URL}>GitHub</a>. That licence, not these terms, governs your use of the code.
      </p>

      <h2>Other sites</h2>
      <p>
        The site links to GitHub and LinkedIn. Those sites have their own terms and privacy
        policies, which apply when you visit them.
      </p>

      <h2>No warranty</h2>
      <p>
        The site is provided as it is, without warranty of any kind. It may change, contain
        mistakes, or be unavailable at times.
      </p>

      <h2>Liability</h2>
      <p>
        As far as the law allows, {OPERATOR} is not liable for any loss arising from your use of the
        site. Nothing in these terms limits liability that the law doesn’t allow to be limited, or
        takes away your rights as a consumer.
      </p>

      <h2>Changes to these terms</h2>
      <p>Changed terms are posted on this page with a new date, and apply from that date.</p>

      <h2>Law and courts</h2>
      <p>
        These terms are governed by the laws of the State of Israel, and the competent courts in Tel
        Aviv-Yafo have exclusive jurisdiction over any dispute about them. If you’re a consumer
        living elsewhere, you keep any protection that the law where you live gives you.
      </p>
    </LegalPage>
  )
}
