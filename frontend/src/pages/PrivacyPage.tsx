import { CONTACT_EMAIL, LAST_UPDATED, OPERATOR } from './legal/legal'
import LegalPage from './legal/LegalPage'

/**
 * Accurate to the site as it is: invite-only accounts with one session
 * cookie, and nothing else collected. Update it before that changes.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      heading="Privacy policy"
      title="Privacy policy – JobPilot"
      updated={LAST_UPDATED.privacy}
    >
      <p>
        This policy explains what personal data the JobPilot website collects and the rights you
        have over it, under the EU General Data Protection Regulation (GDPR) and Israel’s Protection
        of Privacy Law, 5741-1981, as amended by Amendment 13.
      </p>
      <p>
        In short: visiting the site collects no personal data, and it runs no analytics. If you have
        an account, JobPilot keeps your email address, a hash of your password and your login
        sessions, and sets one cookie that keeps you logged in.
      </p>

      <h2>Who runs JobPilot</h2>
      <p>
        JobPilot is run by {OPERATOR}, an individual developer in Israel, who is the controller of
        any personal data the site handles (the database owner, in the words of Israeli law). You
        can write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> about anything in this
        policy.
      </p>

      <h2>Visiting without an account</h2>
      <ul>
        <li>
          Nothing that identifies you is collected. There are no analytics, no tracking pixels and
          no advertising or tracking cookies.
        </li>
        <li>
          No third parties see your visit through the site. Its fonts, icons and scripts are all
          served from the site itself.
        </li>
        <li>
          The signup and login forms send what you type to JobPilot’s own server only when you
          submit them. If you try to sign up with an email that hasn’t been invited, nothing is
          stored.
        </li>
        <li>The Match demo uses made-up sample data and runs entirely in your browser.</li>
      </ul>

      <h2>Your account</h2>
      <p>Accounts are open to invited emails only, for now. When you sign up, JobPilot stores:</p>
      <ul>
        <li>your email address, which names your account</li>
        <li>
          a hash of your password, made with argon2id. The password itself is never stored, and
          nobody, the author included, can read it back from the hash
        </li>
        <li>
          your sessions: for each browser you’re logged in on, a hash of its session identifier, and
          when the session started, was last used and runs out.
        </li>
      </ul>
      <p>
        JobPilot uses this data only to give you the account you asked for: the legal basis is the
        performance of a contract with you (GDPR Article 6(1)(b)). You don’t have to provide it, but
        without it there is no account. Nobody else receives it. [Hosting provider, which would
        store it on JobPilot’s behalf: to be completed before launch.]
      </p>
      <p>
        A session ends when you log out, or after 30 days without use. Your account is kept until
        you ask for it to be deleted. Deleting it from within the app comes in a later update; until
        then, write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and it will be
        deleted, with everything in it.
      </p>

      <h2>The one cookie</h2>
      <p>
        Logging in or signing up sets one cookie, named <code>__Host-jobpilot_session</code>. It
        holds a random identifier that keeps you logged in, and nothing else. The site’s scripts
        can’t read it, and your browser sends it only to JobPilot itself, only over a secure
        connection. It lasts 30 days from your last visit, and logging out deletes it.
      </p>
      <p>
        This cookie is strictly necessary for the account you asked for, so the site doesn’t ask for
        your consent to it. It isn’t used for analytics or advertising, and the site sets no other
        cookies.
      </p>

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

      <h2>What comes later</h2>
      <p>
        Match scores, tailored resumes and application tracking will need more personal data: your
        experience, the job postings you save, a key for the AI provider you choose, and read-only
        access to your Gmail. None of it is collected yet. Before it is, this policy will be updated
        to say what is collected and why, the legal basis, who receives it, how long it is kept, and
        whether you are required to provide it, as GDPR and Amendment 13 require.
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
        answer within one month. If you have no account, the answer will most likely be that there’s
        nothing to provide.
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
