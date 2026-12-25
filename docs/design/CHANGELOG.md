# Design changelog

Dated entries, newest first. Each entry says what changed in the design language and why. Details live in [README.md](README.md).

## 2026-12-25: a plain match on the posting page (ticket #81)

The posting page shows its match between the actions and the text: progress, score and word, match reasons with their cited lines, and gaps. It uses existing components, colours and tokens only. Its real design is ticket #82.

- **Trial result:** a match from the fake model says that it isn't a real judgement.

## 2026-12-25: job posting pages (ticket #79)

The reader can save job postings: a list, a page for each, and a form to add and correct. No colour or token changed. Details in [README.md](README.md#job-posting-pages).

- **Header:** "Job postings" joins Experience and Settings.
- **`ConfirmDelete`:** the delete dialog of the Experience pages, now a shared component that both use.
- **Text sheet:** a pasted posting is shown as text with its line breaks, never as HTML.

## 2026-12-25: Settings (ticket #56)

The Settings page has its content: change password and delete account. No colour, token or component changed.

- **Sections:** each setting is a heading with its form under it, in a column as wide as the login form; Delete account is last. A new setting is one more section.
- **Delete account** reuses the document delete pattern: a native modal `<dialog>` that opens on "Keep my account", asks for a typed phrase and the password, and puts a wrong password at its field.
- **After deleting,** the home page shows a short notice in a status region, so it is announced.

## 2026-12-25: search your experience (ticket #60)

The Experience page can search the reader's lines by meaning. No colour, token or component changed. Details in [README.md](README.md#experience-pages).

- **Results** are lines on a sheet, nearest first, with their heading, their documents and a similarity. Not highlighted: nothing cites them.
- **Similarity** is a plain two-decimal number, so it doesn't look like a match score.
- **Many copies:** a line in more than four documents folds the rest into a native `<details>`.

## 2026-12-25: processing progress (ticket #59)

Experience lines are now processed in the background, and the Experience pages show it. No colour, token or component changed. Details in [README.md](README.md#experience-pages).

- **Line marks:** the dashed circle (waiting) is joined by a tick (processed) and an exclamation mark (couldn’t be processed). The legend lists only the marks on the sheet.
- **Failures** are said in plain text with their reason and "Process again". Not in Error red, which stays for form errors.
- **Live progress:** counts update in place; only the outcome is announced.

## 2026-12-14: Experience pages (ticket #58)

The first pages of the signed-in app with real content. No colour or token value changed. Details in [README.md](README.md#experience-pages).

- **Experience pages:** the list of Experience documents (with its empty state), a document's lines under their headings on a sheet, the add and replace form, and a delete confirmation in a native `<dialog>`.
- **`TextButton`:** a secondary action drawn as a standalone link ("Delete", "Keep it"), since there is still no secondary button style.
- **`TextAreaField` and `FieldError`:** the field shell now also wraps a textarea, and its red-pen note can stand alone under a fieldset. File inputs get a styled "Choose file" button.
- **Waiting mark:** a small dashed Graphite circle before each line not yet processed, with a legend. Not yellow: the Highlighter still means cited.
- **App header:** "Experience" stays marked on a document's own pages.

## 2026-12-14: accounts and the app shell (ticket #53)

The signup and login forms now talk to the API, and the signed-in app has its own header. No colour or token value changed.

- **App header** (`AppHeader`): wordmark, "Experience" and "Settings", theme toggle, and a compact "Log out" button. The page shown is marked with `aria-current="page"`, drawn with the same pen stroke as the current landing section.
- **`Wordmark`** was taken out of the site header, so both headers share it. **`Button`** gained `compact`, like `ButtonLink`.
- **"Open app"** replaces "Log in" and "Sign up" in the site header and footer when signed in.
- **Form-level errors** (wrong password, not invited, no answer) are red-pen notes in the status area. The intro and margin notes changed: see [README.md](README.md#signup-and-login).
- **One cookie:** principle 7 and the "no cookies" lines (footer, trust section) now say the site's only cookie keeps you logged in.
- **Legal pages** each carry their own "last updated" date.

## 2026-12-04: whole-site audit (ticket #32)

Fixes from the accessibility, privacy and performance audit ([results](../accessibility-audit.md)). No colour, token or copy changed.

- **Forced colours** (Windows contrast themes): cited lines use the system's `Mark` and `MarkText`, uncited lines show no rule, and the primary button gets a border. A highlight drawn with a background image, or a control with no border, disappears there.
- **Focus follows scrolling:** "Back to top" now moves focus to the header, and a link to the page already shown returns to its top.
- **Tap targets:** short standalone links ("Log in", "Terms") are widened past 44 px by an invisible box. Nothing moves.
- **Font preload:** Alegreya 700 and Alegreya Sans 400 and 700 are fetched early, which removed the layout shift as fonts swapped in.
- **Accepted deviation:** the theme control stays one light/dark button (#39), though spec #1 asks for light / dark / system.

## 2026-12-04: legal pages and the Hebrew accessibility statement (ticket #31)

Privacy policy, terms of use and the accessibility statement in English and Hebrew, each marked as a draft until a lawyer reviews it. The author approved the copy. Layout and rules in [README.md](README.md#legal-pages). No colour or token value changed.

- **Hebrew route** `/he/accessibility`, right to left. The English header, footer and skip link stay left to right with `lang="en"`.
- **No Hebrew link in the footer** (author's call), unlike the footer wireframe. The English statement links to the Hebrew one with a small inline link rather than a standalone one, so it isn't a focal point.
- **Noto Sans Hebrew** 400 and 700 joined both font stacks as the Hebrew fallback, with a `unicode-range`, so only Hebrew pages download it.
- **New pen mark** `PenOval`, ringing "Draft".
- **`.legal-text`** (index.css) spaces the pages' headings, paragraphs and lists.

## 2026-12-04: signup and login forms (ticket #28)

`/signup` and `/login` are now real forms, and `TextField`, `Form` and `FormStatus` are new components ([components.md](components.md#textfield)). The author approved the copy, the 8-character minimum and the error colour.

- **Seventh colour, `error`:** `#A8201A` / `#FF9D93`, for form errors only. One new contrast pair: on Paper (6.79, 8.88).
- **Errors are red-pen notes** (Alegreya italic, −1°, after the new `PenAlert`, an exclamation mark in a pen ring), and the field's box doesn't change. The author found a red box too ordinary, and rejected a circle or stroke drawn on the box, a ruled-line field, a red start-edge rule and a hooked arrow before the note.
- **Less plain:** a pen stroke under each heading and the margin note "nothing leaves this page" (new copy, approved by the author) beside the button.
- **Copy** for both pages, the errors and the status is in [README.md](README.md#signup-and-login).
- **Errors** appear on submit, with focus on the first invalid field and every error announced; typing updates or clears them.
- **No disabled button style:** nothing is sent, so the button never waits.

## 2026-12-04: pen links and header monogram (ticket #39)

The author found blue underlined links bland and approved this direction from mockups. No colour or token value changed.

- **Link rule replaced.** "Links are always underlined" in Pen is now: Ink text; nav and footer links have a 1px Rule underline that gives way to a pen stroke on hover and focus; inline links keep a permanent 2px Pen underline ([README](README.md#links)). Pen is no longer the resting colour of links.
- **Sequence:** underline fades (`stagger`), then the stroke draws (1.5 × `base`, so it reads as drawn without feeling slow), and the reverse on leave, so the two never overlap. Reduced motion swaps them instantly.
- **Inline links have no hover change.** The old thicker underline on hover is gone.
- **All standalone links** follow the nav and footer rule, including "Try the demo" and "Read the source", and the skip link follows the inline one.
- **Header "B":** a pen-ringed "J" monogram beside "JobPilot" in Alegreya 700, in place of the Alegreya Sans wordmark.
- **Current section:** the header marks the section crossing a line 40% down the viewport with the pen stroke and `aria-current="location"`. Between linked sections, nothing is marked.
- **Smaller header controls**, after the author saw them beside the new links: "Sign up" is 32 px tall (`compact`), and the theme `<select>` pill is now a 32 px button that flips light and dark, with new `MoonIcon` and `SunIcon` (`ContrastIcon` is gone). There's no System option to pick; flipping back to the system's theme drops the override.
- **Rule underline contrast** was already above 3:1 against Paper (3.55 light, 3.79 dark) and Desk (3.16, 4.07).

## 2026-12-04: interactive Match demo (ticket #30)

The demo slot on `/` is now the interactive demo, with the approved data, copy and motion. No colour or token value changed. Details in [components.md](components.md#match-demo).

- **Live region** reads the approved sentence and then each reason and any gap, for example "… partial match, 2 match reasons. 1. Has tested a React design system for accessibility. 2. Has built backend services like the portal needs. Not in Tal’s experience: Kubernetes." (author's choice). It says nothing on load.
- **Cited lines** are `<mark>` elements. After the superscript, screen readers hear "Cited by match reason N." (or "match reasons 3 and 4"). This wording is new and approved by the author.
- **Posting summaries** show in each choice, under company and title, in Graphite `caption` (author's choice; the wireframe didn't place them). The radio's name is company and title; the summary is its description.
- **Hover only** re-marks a reason's lines. Focus doesn't, because that would make each reason a Tab stop (author's choice). The pen draws a ring round the hovered reason's number, the other reasons fade to Graphite (6.40:1 on Desk in light, 8.64:1 in dark), and the cursor over the reasons is the arrow. The author asked for this because a plain hover looked like ordinary text, and a Pen start-edge rule beside the number looked cluttered.
- **New pen mark** `PenArrow`, after the margin note, pointing at the sheet.
- **Superscript numbers** are set in Sans bold `caption`, so they stay legible beside 19 px serif lines.
- **Selected choice** has a 2 px Pen edge, drawn as the Pen border plus a 1 px Pen ring outside it, so the choices don't shift when the selection moves.

## 2026-12-04: landing page sections (ticket #29)

`/` now has every section in the approved order, with the approved copy. The demo's section is a placeholder until #30. No colour changed.

- **Demo slot:** the Desk band with the approved heading and a dashed box saying "The demo isn't built yet." That sentence is new and temporary; #30 replaces the box.
- **In-page links** are now in the header (from `md`) and the footer ("How it works", "Try the demo"). Following one, from any page, scrolls to the section and moves focus to it.
- **Hero headline:** a new token `--container-headline` (820 px, `max-w-headline`). From `lg` it wraps normally rather than balanced, so it breaks as drawn.
- **Diagram:** left to right from `lg`, top to bottom below it, because the wide drawing's text gets too small in a narrower column. Its accessible name, which describes the connections, is new wording.
- **Architecture:** [ARCHITECTURE.md](../ARCHITECTURE.md) gained the arrow from the API to the AI provider that the approved diagram draws.
- **Gmail is strictly read-only** (author’s decision). The trust copy stands, and ARCHITECTURE.md no longer asks for a send scope, so the weekly digest needs another way to be delivered.
- **Cited line in the bullet sample:** its own block under "From:", so it has one unbroken Pen rule.
- **Step numbers** sit in a 64 px pen ring.

## 2026-12-03: core components and page layout (ticket #27)

Button, ButtonLink, TextLink, Surface, Container, two icons, two pen marks and the shared page layout, described in [components.md](components.md). Every page now has the skip link, header and footer. No colour changed.

- **One button style** (primary). Its hover is Ink under a Paper label, a new contrast pair (15.02 light, 14.73 dark).
- **404 page:** "404" in a pen ring, "Page not found", one sentence and a "Go to the home page" button. The ring is a pen mark the design didn't list for this page.
- **New token** `--container-note` (36ch, `max-w-note`), for the footer summary's measure in the footer wireframe.
- **Breakpoints stay Tailwind's defaults:** `sm` for the theme toggle, `md` for the 32 px gutter and the four-column footer.
- **Not in the header or footer yet**, because what they point at doesn't exist: "How it works" and "How it's built" (header), "How it works" and "Try the demo" (footer, all #29), and the Hebrew statement link (its ticket).
- **Header at 375 px** shows the theme icon, "Log in" and "Sign up", and wraps on narrower screens.

## 2026-12-03: theme toggle (ticket #26)

Visitors can choose Light, Dark or System; System is the default. No token or colour changed. The component is described in [components.md](components.md#theme-toggle).

- **A native `<select>` in the pill**, rather than radio buttons or a menu: it shows and announces the current choice and fits a 375 px header. Below 640 px only the icon shows.
- **The choice is stored in `localStorage`** and applied by an inline script before first paint. System stores nothing.
- **Switching cross-fades over `base`** where the browser supports view transitions. Reduced motion makes it instant.

## 2026-12-03: tokens in code (ticket #25)

The approved design is now code: every token lives in `frontend/src/styles/theme.css` (Tailwind v4), explained in [tokens.md](tokens.md) and rendered at `/style-guide` in development. No value changed. Decisions:

- **Light and dark in one definition:** each colour is a `light-dark()` value, following the system theme through `color-scheme`. The theme toggle (#26) sets `color-scheme` on `<html>`.
- **Only approved tokens compile.** Tailwind's default colours, sizes, radii, shadows and easings are removed, and spacing is limited to the approved steps (plus 0).
- **Renamed type token: `sheet` became `experience`.** Tailwind's `text-*` utilities cover both colour and size, so `text-sheet` set the Sheet colour instead of the 19 px size. Same value, new name.
- **Two tokens the design implied but didn't name:**
  - `cta` (36 → 56 px, serif 700) for the final call to action's heading, which the README specifies as "between h2 and h1".
  - `sheet-edge`, which is transparent in light and Rule in dark, so a paper surface uses one class pair (`border-sheet-edge shadow-sheet`) for "shadow in light, Rule border in dark".
- **Line-length tokens:** `max-w-prose` (68ch), `max-w-lead` (60ch) and `max-w-content` (72rem), from the README's measures.
- **Fonts self-hosted** as static Latin woff2 files (Alegreya 400, 400 italic, 600, 700; Alegreya Sans 400, 700) under the SIL OFL, with each licence next to its files. Static files beat the variable font because a page loads only the weights it uses.
- **Not yet:** Noto Sans Hebrew is left to the Hebrew accessibility statement's ticket, which loads it on that page only.

## 2026-12-02: initial design language (ticket #24)

Approved by the author in the ticket #24 session.

- **Direction:** "the reviewer's desk". The page looks like a resume reviewed with a pen and a highlighter, and the highlighter marks only cited Experience.
- **Colour:** six named colours with light and dark values, Paper, Sheet, Ink, Graphite, Pen (`#2440B3` / `#9DB0FF`) and Highlighter (`#FFE14D` / `#4F4300`), plus two derived tokens, Rule (borders) and Desk (demo band, footer). Every text pair meets WCAG 2.2 AA in both themes; the ratios are in the README.
- **Type:** Alegreya (headings, Experience lines, the Match score) and Alegreya Sans (interface and body), self-hosted under the SIL OFL, with Noto Sans Hebrew for the Hebrew accessibility statement. Body text is 20 px.
  - Considered and rejected: Atkinson Hyperlegible Next (slashed zero and heavy 8), Source Serif 4 with Figtree (geometric sans clashed with the pen-drawn serif), and Source Sans 3.
- **Spacing:** 4 px base, sections 64 / 128 px apart. Radius 0 / 4 / 8 / 16 px / full. One shadow, `sheet`.
- **Motion:** 120 / 200 / 480 ms with an 80 ms stagger. No scroll-triggered entrances. Reduced motion sets every duration to 0.
- **Bold element:** the highlighter sweeping across cited Experience lines, with the Match score inside a pen-drawn ring. It plays once when the demo first appears, then only when the user acts.
  - A large heavy sans numeral for the score was rejected as too blunt.
- **Supporting pen marks** added because the first mockup felt a little plain: the Desk band behind the demo, the Experience sheet turned −0.6°, an italic pen margin note, the pen-ringed step numbers, and the signature stroke in the footer. The h1 grew to 76 px.
- **Landing page:** the layout and copy for every section are approved and recorded in the README. Decisions:
  - Gaps are shown as "Not in Tal's experience: …" rather than as Match reasons.
  - "How it's built" carries no version numbers and mirrors `docs/ARCHITECTURE.md`.
  - The footer has no "project" link group; GitHub and LinkedIn sit under the signature.
- **Demo data:** the fictional job seeker Tal Arbel, and three fictional companies (Kettleby Freight 86, Fernhollow Health 58, Pebblewick Games 21).
