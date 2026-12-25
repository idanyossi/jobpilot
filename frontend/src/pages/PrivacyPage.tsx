import { CONTACT_EMAIL, LAST_UPDATED, OPERATOR } from './legal/legal'
import LegalPage from './legal/LegalPage'

/**
 * Accurate to the site as it is: invite-only accounts with one session
 * cookie, the Experience documents and Job postings their owners save, and the in-memory
 * counts that limit wrong passwords. Update it before
 * that changes.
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
        sessions, and sets one cookie that keeps you logged in, and briefly counts failed logins by
        IP address and email to stop password guessing. If you save experience documents, such as a
        resume, it keeps their text too, and the same goes for job postings you save, with the link
        you give, and the match JobPilot works out between the two. If you save an AI key it keeps
        that, encrypted. If the installation is set to use OpenAI, your lines, your searches and
        short phrases from your job postings are sent to OpenAI on your own key. You can delete the
        account, and with it all of this, from Settings.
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
        A session ends when you log out, or after 30 days without use. Changing your password in
        Settings logs you out of every other browser. Your account is kept until you delete it.
      </p>

      <h2>Your experience</h2>
      <p>
        When you add an experience document (a resume or a project write-up), JobPilot stores what
        you give it. Everything here is what you choose to paste or upload, so it may include
        personal data about you, such as your name, work history and contact details. JobPilot
        stores:
      </p>
      <ul>
        <li>the document’s title, its kind (resume or project) and its full text</li>
        <li>
          the lines it splits the text into, each with the heading it sits under and its place in
          the document, so that a match can point at the exact line it rests on
        </li>
        <li>
          for each line, where it is in processing and, if processing failed, the reason, plus a
          vector: a list of numbers that an embedding model makes from the line, which lets JobPilot
          search your lines by meaning. The name of the model that made the vector is stored with it
        </li>
        <li>when the document was added and last replaced.</li>
      </ul>
      <p>
        JobPilot uses this only to show you your documents and to search them for you: the legal
        basis is, again, the performance of a contract with you (GDPR Article 6(1)(b)). Nothing
        requires you to add any; without it JobPilot has nothing to search. Your documents are shown
        only to you.
      </p>
      <p>
        Each JobPilot installation turns lines into vectors with one model, chosen by whoever runs
        it. Which applies to you depends on how this installation is set up:
      </p>
      <ul>
        <li>
          With the default setup, the model runs on the same computer as JobPilot’s server, in a
          program called Ollama. Your lines and your search queries stay on that computer: they are
          sent to no other service. Whoever runs the installation can instead point it at Ollama on
          another computer, which then receives them.
        </li>
        <li>
          If the installation is set to use OpenAI, each of your lines (with the heading it sits
          under) and each search query you type is sent to OpenAI, over an encrypted connection, to
          be turned into a vector, using your own AI key from Settings. If you have not saved a key,
          nothing is sent: the lines wait, marked as failed, until you save one. OpenAI receives the
          text, your key and the server’s network address, and handles them under its own terms and
          privacy policy. JobPilot sends nothing else about you with it, and its requests do not
          carry your name or email. The legal basis is the performance of a contract with you (GDPR
          Article 6(1)(b)).
        </li>
      </ul>
      <p>
        If you are unsure which applies, ask whoever runs the installation, or write to the address
        below.
      </p>
      <p>
        Deleting a document deletes its lines and vectors with it. Replacing a document keeps the
        lines whose text and heading did not change, with their vectors, and deletes the others and
        their vectors; the new lines get new vectors.
      </p>

      <h2>Your job postings</h2>
      <p>
        When you save a job posting, JobPilot stores what you give it: the company, the title, the
        link if you add one, and the text you paste, with its line breaks, and when it was saved and
        last corrected. It is what you choose to paste, copied from an advertisement a company
        published, and it is stored as you typed it. JobPilot doesn’t open the link or fetch
        anything from it: it only keeps the address and shows it to you, and when you click it, your
        browser opens it in a new tab, on the other site’s terms. Only links that start with http://
        or https:// are kept.
      </p>
      <p>
        JobPilot uses this only to show you your saved job postings, let you correct or delete them,
        and work out how well each one fits your experience (see “Your matches”): the legal basis is
        the performance of a contract with you (GDPR Article 6(1)(b)). Nothing requires you to save
        any. They are shown only to you, and the whole text of a job posting is sent to no other
        service. You can delete a job posting at any time, and it is removed at once, as is every
        job posting when you delete your account.
      </p>

      <h2>Your matches</h2>
      <p>
        When you save a job posting, JobPilot works out by itself how well it fits your experience,
        and stores the result with the job posting: what the posting asks for, in short phrases;
        whether your experience shows each one, with a sentence that says how and a reference to the
        experience lines it rests on; a score from 0 to 100; the name of the model that judged it;
        when; and codes that tell whether the texts have changed since. If it fails, JobPilot keeps
        the reason. No copy of your lines is stored with a match. The legal basis is the performance
        of a contract with you (GDPR Article 6(1)(b)).
      </p>
      <p>
        A match is worked out automatically, by a model that can be wrong. It is information for you
        alone: it is shown to nobody else, no employer receives it, and JobPilot decides nothing
        about you with it.
      </p>
      <p>
        This is done on the server that runs JobPilot, with one exception. If the installation is
        set to use OpenAI, the short phrases that say what a job posting asks for are sent to OpenAI
        on your own key, as your searches are, to find the lines that fit them.
      </p>
      <p>
        Deleting an experience line, by deleting or replacing its document, removes every reference
        to it and every sentence written about it. The score and the list of what the posting asks
        for stay until you delete the job posting. Deleting the job posting, or your account,
        removes the match at once.
      </p>

      <h2>Your AI key</h2>
      <p>
        In Settings you can save your own AI key, for now an OpenAI API key. It is optional: without
        one, nothing here changes. If you save one, JobPilot stores:
      </p>
      <ul>
        <li>
          the key, encrypted with AES-256-GCM under a secret held by JobPilot’s server and tied to
          your account, so a copy of the stored value can’t be read without that secret
        </li>
        <li>
          the provider it belongs to (OpenAI) and its last four characters, so you can recognise it.
        </li>
      </ul>
      <p>
        The page and the server’s answers show only the provider and those four characters, never
        the key, and the key is kept out of the server’s logs. It is kept in your browser only while
        you type it into the form, and is not saved in your browser’s storage.
      </p>
      <p>
        When you save a key, JobPilot sends it to OpenAI in one test request that lists the models
        your key can use, which costs nothing, to check that OpenAI accepts it. A key OpenAI refuses
        is not saved. If that listing is refused, JobPilot makes one more test request, to turn one
        word into a vector, because a key limited to embeddings is allowed to do that and not to
        list models. In an installation set to use OpenAI, the key is also sent to OpenAI whenever
        your lines or searches are embedded, as described under “Your experience”; otherwise this
        test is the only time it leaves JobPilot’s server. OpenAI receives the key and the server’s
        network address, and handles them under its own terms and privacy policy. The legal basis is
        the performance of a contract with you (GDPR Article 6(1)(b)): the key is what lets JobPilot
        work on your behalf with your own provider account.
      </p>
      <p>
        You can replace the key or remove it at any time in Settings. Removing it deletes the stored
        key and its hint at once, and so does deleting your account.
      </p>

      <h2>Deleting your account</h2>
      <p>
        You can delete your account yourself, in Settings, by typing a confirmation and your
        password. JobPilot then deletes, from its database and in one step: your email address, your
        password hash, all your sessions, and every experience document you added, with its lines
        and vectors, every job posting you saved, with its match, and anything else stored under
        your account. It can’t be undone, and it logs you out. [Backups of the database, and how
        long they keep a deleted account: to be completed before launch.]
      </p>

      <h2>Limits on wrong passwords</h2>
      <p>
        To slow down people guessing passwords, JobPilot counts failed attempts. Each failed login
        or signup is counted against the IP address it came from (for IPv6, the first 64 bits of the
        address, which identify one network rather than one device) and against the email address
        typed; each wrong password at Settings is counted against your account. These counts, with
        the time of the first failure, are kept only in the server’s memory: they are never written
        to the database or to logs, and a restart erases them. A count is also erased after 15
        minutes, and a successful login erases the email’s count. At most 10,000 entries of each
        kind are kept at once, and the oldest are dropped first. Past five wrong tries for one
        email, or twenty from one address, further attempts are refused for the rest of that window.
        The legal basis is JobPilot’s legitimate interest in protecting accounts from being guessed
        (GDPR Article 6(1)(f)). Nobody else receives these counts.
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
        Match scores, tailored resumes and application tracking will need more personal data: the
        job postings you save, and read-only access to your Gmail. None of it is collected yet.
        Before it is, this policy will be updated to say what is collected and why, the legal basis,
        who receives it, how long it is kept, and whether you are required to provide it, as GDPR
        and Amendment 13 require.
      </p>

      <h2>Your rights</h2>
      <p>
        You can delete your account and what is in it yourself, in Settings, and delete or replace
        any experience document on its page. For anything else, write to us. Under GDPR, you can ask
        to:
      </p>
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
