import { CONTACT_EMAIL, OPERATOR } from './legal/legal'
import LegalPage from './legal/LegalPage'

/** Accurate to the site as it is: it collects nothing. Update it before that changes. */
export default function PrivacyPage() {
  return (
    <LegalPage heading="Privacy policy" title="Privacy policy – JobPilot">
      <p>
        This policy explains what personal data the JobPilot website collects and the rights you
        have over it, under the EU General Data Protection Regulation (GDPR) and Israel’s Protection
        of Privacy Law, 5741-1981, as amended by Amendment 13.
      </p>
      <p>
        In short: today this site collects no personal data. It sets no cookies, runs no analytics,
        and sends nothing you type into its forms anywhere.
      </p>

      <h2>Who runs JobPilot</h2>
      <p>
        JobPilot is run by {OPERATOR}, an individual developer in Israel, who is the controller of
        any personal data the site handles (the database owner, in the words of Israeli law). You
        can write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> about anything in this
        policy.
      </p>

      <h2>What the site collects today</h2>
      <ul>
        <li>
          Nothing that identifies you. There are no accounts, no analytics, no tracking pixels and
          no cookies.
        </li>
        <li>
          No third parties see your visit through the site. Its fonts, icons and scripts are all
          served from the site itself.
        </li>
        <li>
          The signup and login forms check what you type in your browser and send it nowhere.
          Accounts aren’t open yet.
        </li>
        <li>The Match demo uses made-up sample data and runs entirely in your browser.</li>
      </ul>

      <h2>What your browser keeps</h2>
      <p>
        If you switch between the light and dark theme, your browser remembers your choice in its
        local storage, under the name “theme”. It holds only the word “light” or “dark”, stays on
        your device and is never sent to the site. Switching back to your system’s theme removes it,
        as does clearing this site’s data in your browser.
      </p>

      <h2>Server logs</h2>
      <p>
        Once the site is online, the server that delivers its pages will receive the technical
        details that every web request carries, such as your IP address and browser type. [Hosting
        provider, what it logs and how long it keeps it: to be completed before launch.]
      </p>

      <h2>When accounts open</h2>
      <p>
        Accounts, match scores, tailored resumes and application tracking will need personal data:
        your email address, your experience, the job postings you save, a key for the AI provider
        you choose, and read-only access to your Gmail. None of it is collected yet. Before it is,
        this policy will be updated to say what is collected and why, the legal basis, who receives
        it, how long it is kept, and whether you are required to provide it, as GDPR and Amendment
        13 require.
      </p>

      <h2>Your rights</h2>
      <p>Under GDPR, you can ask to:</p>
      <ul>
        <li>see the personal data held about you</li>
        <li>correct it</li>
        <li>delete it</li>
        <li>restrict or object to its use</li>
        <li>receive it in a portable format</li>
        <li>withdraw any consent you gave.</li>
      </ul>
      <p>
        Under Israel’s Protection of Privacy Law, you can ask to review information about you held
        in a database, and to have it corrected or deleted if it is wrong, incomplete, unclear or
        out of date.
      </p>
      <p>
        Send requests to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. You’ll get an
        answer within one month. Since the site holds no personal data today, the answer will most
        likely be that there’s nothing to provide.
      </p>
      <p>
        You can also complain to a data protection authority: in Israel, the Privacy Protection
        Authority; in the EU, the authority in the country where you live or work.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        A changed policy is posted on this page with a new date. A change that starts collecting new
        data is posted before the collecting starts.
      </p>
    </LegalPage>
  )
}
