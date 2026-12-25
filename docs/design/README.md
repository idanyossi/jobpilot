# JobPilot design language

This folder records how JobPilot looks, moves and speaks, and why. The author approved this plan on 2026-12-02 in ticket #24 (spec #1). Later tickets build from it without asking again. If a later change departs from it, update this file and add an entry to [CHANGELOG.md](CHANGELOG.md).

Once tokens and components exist in code, the code is the source of truth and these docs explain it. [tokens.md](tokens.md) lists every design token and why it exists, and [components.md](components.md) describes each component and when to use it.

## Contents

- [Direction](#direction-the-reviewers-desk)
- [Principles](#principles)
- [Voice](#voice)
- [Colour](#colour)
- [Type](#type)
- [Spacing, radius and shadow](#spacing-radius-and-shadow)
- [Motion](#motion)
- [The bold element](#the-bold-element-the-highlighter-and-the-pen)
- [Landing page](#landing-page): layout, wireframes and copy for each section
- [Signup and login](#signup-and-login): layout and copy
- [Legal pages](#legal-pages): privacy, terms and the bilingual accessibility statement
- [Experience pages](#experience-pages): the list, a document's lines, adding, replacing and deleting
- [Job posting pages](#job-posting-pages): the list, a posting's text, adding, correcting and deleting
- [Demo data](#demo-data)

## Direction: the reviewer's desk

JobPilot's core promise is that every **Match reason** and every **Tailored bullet** points at a real line of the user's **Experience**. So the page looks like a resume that someone has reviewed carefully: cool white paper, blue-black ink, a blue ballpoint pen for actions and annotations, and a yellow highlighter that appears only where something is cited.

We chose this over the common generated-page defaults (cream and terracotta, near-black with an acid accent, newspaper hairlines, rows of identical rounded cards) because it comes from the product's own idea, evidence, rather than from a style trend.

## Principles

1. **Highlight means evidence.** The Highlighter colour marks a line of Experience that something cites, and nothing else: no highlighted headline words, buttons or decoration. If a reader sees yellow, something is being backed up.
2. **Spend boldness in one place.** The highlighter sweep and the pen-drawn ring around the Match score are the memorable moment. Everything around them stays quiet: start-aligned type, few borders, no decorative gradients, no card grids.
3. **Platform first, no UI dependencies** ([ADR-0002](../adr/0002-no-ui-component-libraries.md)). Components are written in-house on native HTML: `<dialog>`, the `popover` attribute, `<details>`, real form controls, `<fieldset>` radio groups, `<meter>`-style semantics. Icons are our own inline SVG components, and fonts are self-hosted files. A UI package is added only when the browser can't do the job and we'd otherwise write 200+ lines of tricky code. Dev-only testing tools are not UI libraries.
4. **Tokens only.** Every colour, size, space, radius, shadow and duration comes from a token defined once in the Tailwind v4 theme, with light and dark values. A raw hex value or a magic pixel number in a component is a bug.
5. **Accessible by construction** (WCAG 2.2 AA, which covers Israeli Standard IS 5568):
   - Colour is never the only signal.
   - Every text pair meets AA in both themes (see the ratios below).
   - Focus is always visible.
   - Tap targets are at least 44 × 44 px.
   - Reduced motion is respected.
   - Content reflows at 320 px and at 200% zoom without sideways scrolling.
   - It survives forced colours: nothing relies on a background image or a borderless fill to be seen.
6. **Direction-ready.** Layout uses CSS logical properties (`padding-inline`, `margin-block`, `inset-inline-start`, `border-inline-start`). Content is start-aligned, so a Hebrew page with `dir="rtl"` mirrors with no extra CSS. Nothing on the landing page is centred.
7. **Private by default.** No third-party requests (fonts, icons and scripts are all served by us), no analytics, no accessibility overlay widget, and one cookie only: the strictly necessary session cookie of a signed-in user (#53).

## Voice

- **Plain and second person.** Say what JobPilot does for "you", in everyday words: "Know why a job fits you, line by line."
- **Glossary vocabulary, written as ordinary words.** Use the [glossary](../../GLOSSARY.md) terms (experience, job posting, match, match score, match reason, tailored bullet, application, application status) in lowercase in running copy, never their *Avoid* synonyms (no "profile", "listing", "fit score", "AI bullet").
- **Sentence case everywhere**, including buttons and headings. No all-caps labels and no eyebrow labels above headings.
- **Buttons start with a verb and say what happens:** "Sign up", "Try the demo".
- **No filler.** No "please", "simply", "just", "easy", "seamless", "unlock", and no exclamation marks.
- **Honest about status.** "Accounts open soon." "Worker: in progress." "Sample data. Tal and all three companies are made up." Never imply something works when it doesn't yet.
- **Errors say what happened and how to fix it**, in the interface's voice, without apologising.

## Colour

Seven named colours, each with a light and a dark value, plus two derived tokens (Rule and Desk) that are not used for text.

| Name | Light | Dark | Role |
|---|---|---|---|
| **Paper** | `#F6F7F9` | `#131823` | Page background |
| **Sheet** | `#FFFFFF` | `#1B2130` | The Experience sheet, form fields, Job posting choices |
| **Ink** | `#1A2130` | `#E7EAF0` | Body text, headings, the Match score number |
| **Graphite** | `#4A5366` | `#A7AFBF` | Secondary text, captions, notes |
| **Pen** | `#2440B3` | `#9DB0FF` | Pen marks (monogram ring, score ring, step rings, margin note, signature stroke, link strokes), the primary button, the focus ring, hover, inline-link underlines, the start-edge rule on cited lines |
| **Highlighter** | `#FFE14D` | `#4F4300` | Background of a cited Experience line, only |
| **Error** | `#A8201A` | `#FF9D93` | Form errors only: the handwritten note under an invalid field (a reviewer's red pen; added in #28) |
| *Rule* (derived) | `#7A8396` | `#6B7489` | Borders of inputs and choices, dividers, the resting underline of nav and footer links |
| *Desk* (derived) | `#E6EAF1` | `#0C1018` | The band behind the demo, and the footer |

**Why these colours:**
- Paper is a cool white, not cream, so the page reads as printed paper under office light and avoids the warm-cream default.
- Ink and Paper are tinted blue-black rather than neutral grey, which matches the pen.
- Yellow was chosen over mint and pink because people read it as "marked" instantly.
- In dark mode the Highlighter is a deep olive, so Ink text on it stays readable (8.16:1), where a bright yellow would glare.

### Contrast ratios (WCAG 2.2 AA: 4.5:1 for text, 3:1 for large text and UI parts)

| Text pair | Light | Dark |
|---|---|---|
| Ink on Paper | 15.02 | 14.73 |
| Ink on Sheet | 16.10 | 13.33 |
| Ink on Desk | 13.35 | 15.80 |
| Ink on Highlighter | 12.37 | 8.16 |
| Graphite on Paper | 7.20 | 8.06 |
| Graphite on Sheet | 7.72 | 7.29 |
| Graphite on Desk | 6.40 | 8.64 |
| Pen on Paper | 7.97 | 8.53 |
| Pen on Sheet | 8.54 | 7.72 |
| Pen on Desk | 7.08 | 9.15 |
| Pen on Highlighter (cited-line rule, focus ring over a cited line) | 6.56 | 4.72 |
| Paper on Pen (primary button label) | 7.97 | 8.53 |
| Paper on Ink (primary button label on hover) | 15.02 | 14.73 |
| Error on Paper (form error notes) | 6.79 | 8.88 |

| Non-text pair (3:1 needed) | Light | Dark |
|---|---|---|
| Rule on Paper | 3.55 | 3.79 |
| Rule on Sheet | 3.81 | 3.43 |
| Rule on Desk | 3.16 | 4.07 |

### Colour rules

- **Never Graphite on Highlighter.** In dark mode that pair is 3.75:1, so cited lines are always set in Ink.
- **The highlight is never the only signal.** The Highlighter fill is only about 1.3:1 against Sheet, so every cited line also carries a 3px Pen rule on its start edge and the number of the Match reason it backs (WCAG 1.4.1 and 1.4.11).
- **Every link is underlined at rest**, in Ink text, so it never takes hover or colour to find one. See [Links](#links).
- **No red, amber or green for scores.** The Match score is shown as a number and a word (strong, partial, weak), never as a traffic-light colour.
- **Focus ring:** a 2px Pen outline with a 2px offset, on every interactive element.
- **Error is for form errors only**, never for scores, buttons or decoration. It's never the only signal: an error is a message in words, with a ringed exclamation mark, in a different face from everything around it.

## Links

Approved by the author from mockups on 2026-12-04 (ticket #39). Every link is visibly a link at rest. Link text is Ink: Pen is for marks, the primary button, focus and hover, not the resting colour of links.

| Kind | At rest | On hover, keyboard focus, or as the current section |
|---|---|---|
| **Standalone** (nav, footer, a link on its own row) | A thin 1px underline in Rule, offset below the text | The underline fades out, then the pen stroke (the `PenStroke` shape, in Pen) draws under the text from the start edge |
| **Inline** (in running text) | A permanent 2px Pen underline, offset below the text. Never without it | No change |
| **Buttons** | Not links to look at: filled Pen, unchanged | Ink fill |

- **The two lines never overlap.** Entering: the underline fades (`stagger`, 80 ms), then the stroke draws (1.5 × `base`, 300 ms, ease-out). Leaving: the stroke un-draws, then the underline returns.
- **Reduced motion** swaps them instantly, with no drawing.
- **Keyboard focus also shows the Pen focus ring.** The stroke is never the only focus signal.
- **Direction:** the stroke draws from the start edge, and mirrors on a right-to-left page.
- **The wordmark** is the one link without an underline: it's a logo.

## Type

Two faces from one family, **Alegreya** (serif) and **Alegreya Sans**, both by Huerta Tipográfica under the SIL Open Font License. They're self-hosted as Latin-subset woff2 files.

**Why Alegreya:**
- Both faces were drawn together from calligraphy, so the interface and the "document" share the same handwriting, and that handwriting matches the pen marks.
- Each pairing we tried earlier clashed in some way. Atkinson Hyperlegible Next was dropped for its slashed zero and heavy-bottomed 8, which the author disliked. Figtree, a geometric face, clashed with the pen-drawn serif.
- Alegreya has a plain zero and an evenly balanced 8.

**Roles:**
- **Alegreya** (serif): h1, h2, h3, Experience lines on the sheet, the Match score number, the pen margin note (italic) and the signature (italic).
- **Alegreya Sans**: everything else, including body, labels, buttons, nav and the footer.
- **Weights to ship:**
  - Alegreya 400, 400 italic, 600 and 700. The variable font may replace these if it's smaller.
  - Alegreya Sans 400 and 700.
- **Hebrew:** neither face has Hebrew glyphs, so both font stacks fall back to **Noto Sans Hebrew** (SIL OFL, 400 and 700, Hebrew subset, self-hosted). Its `unicode-range` means only a page with Hebrew text downloads it (about 7 KB a weight). Hebrew is never set in italic.

**Figures:** Alegreya uses old-style (descending) figures by default, which suit running text. The Match score, "N out of 100" and any data use `font-variant-numeric: lining-nums tabular-nums`.

### Type scale

Alegreya has a small x-height, so sizes sit one step larger than usual. Set in rem, the scale follows the user's browser font size.

| Token | Size (px) | Line height | Face, weight | Use |
|---|---|---|---|---|
| `caption` | 15 | 1.45 | Sans 400 | Notes ("Accounts open soon."), footer bottom line |
| `small` | 17 | 1.5 | Sans 400 / 700 | Labels, buttons, nav, footer links |
| `body` | 20 | 1.55 | Sans 400 | Running text |
| `experience` | 19 | 1.6 | Serif 400 | Experience lines (named `sheet` until ticket #25; see the changelog) |
| `lead` | 24 | 1.45 | Sans 400 | Hero subhead, Match score word |
| `h3` | 26 | 1.25 | Serif 600 | Step and trust headings |
| `h2` | 30 → 40 | 1.15 | Serif 600 | Section headings (fluid from 375 to 1280 px) |
| `h1` | 40 → 76 | 1.0 | Serif 700, letter-spacing −0.01em | Hero headline (fluid) |
| `score` | 28 | 1 | Serif 600, lining figures | The number inside the 64 px pen ring |

Body text is capped at 68 characters per line, and the hero lead at 60.

## Spacing, radius and shadow

**Spacing** uses Tailwind v4's default `--spacing: 0.25rem` (4 px), restricted to these multiples: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128 px.

- **Page gutter:** 16 px on mobile, 32 px on desktop, set with `padding-inline`.
- **Between landing sections:** 64 px on mobile, 128 px on desktop.
- **Content max width:** 72rem (1152 px).

**Radius** grows with the size and importance of the surface, rather than one value everywhere:

| Token | Value | Use |
|---|---|---|
| `none` | 0 | Highlighted lines, single-sided rules |
| `sm` | 4 px | Buttons, inputs, Job posting choices, diagram boxes |
| `md` | 8 px | The Experience sheet, the tailored-bullet sample |
| `lg` | 16 px | Reserved for the one large framed surface if a later page needs it |
| `full` | 9999 px | The theme toggle's circle only |

**Shadow:** there is one shadow token, `sheet`, used only on paper-like surfaces lying on the desk (the Experience sheet and the tailored-bullet sample).
- Light: `0 1px 2px rgb(26 33 48 / 0.10), 0 12px 28px -12px rgb(26 33 48 / 0.25)`
- Dark: no shadow. Use a 1px Rule border instead.

## Motion

| Token | Value | Use |
|---|---|---|
| `quick` | 120 ms | Hover, press, focus colour changes |
| `base` | 200 ms | Swapping the Match score word and reasons, theme switch |
| `mark` | 480 ms | The highlighter sweeping across one cited line; the pen ring drawing itself |
| `stagger` | 80 ms | Delay between consecutive cited lines; a link's underline fading before its stroke draws |
| `ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Things arriving (sweep, ring) |
| `ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Things swapping |

- **No scroll-triggered entrances**, no section fade-ups, no hover lifts on blocks. The only motion that isn't a response to the user is the demo's first playthrough (see below).
- **`prefers-reduced-motion: reduce`** sets every duration to 0. The highlights and the ring appear already drawn, and nothing moves.
- **Direction-aware sweep.** The highlighter grows from the inline-start edge, so it runs right to left in RTL. Animate `background-size` with the background positioned at the inline start, and flip the position under `[dir="rtl"]`, because `transform-origin` has no logical keywords.

## The bold element: the highlighter and the pen

When a Job posting is selected in the demo:

1. The pen ring around the Match score draws itself (`mark`, `ease-out`) while the number and the word (strong, partial or weak) change (`base`).
2. The highlighter sweeps across each cited Experience line in turn (`mark`, `stagger` between lines). Each line gains its Pen start-edge rule and the number of the Match reason it backs.
3. Hovering a Match reason rings its number in pen and re-marks only that reason's lines; the other reasons fade to Graphite. Leaving it restores all of them. (Focus was dropped in #30: reasons aren't controls, so they aren't Tab stops.)

The sequence plays once by itself, the first time the demo enters the viewport, with the default posting selected. After that it plays only when the user acts.

Supporting pen marks, static and drawn in Pen:
- the ring around each "How it works" step number
- the italic margin note beside the demo
- the stroke under the "Built by" signature
- on signup and login: the stroke under the heading, the margin note by the button, and the red-pen [error notes](#signup-and-login)

The Experience sheet is turned −0.6°, as if laid on the desk. Text inside it stays selectable and readable.

## Landing page

The order follows spec #1: header, hero, demo, how it works, trust, how it's built, final call to action, footer. Widths are drawn at 375 px (mobile) and 1280 px (desktop). Everything is start-aligned. The wireframes show structure only; the tables and prose below them carry the details.

### Header

```
Mobile
+------------------------------------+
| (J) JobPilot   (☾)  Log in [Sign up] |
+------------------------------------+

Desktop
+--------------------------------------------------------------------------------------+
| (J) JobPilot        How it works   How it's built   (☾)    Log in    [Sign up]       |
|                     ~~~~~~~~~~~~                                                     |
+--------------------------------------------------------------------------------------+
 (J) = "J" in a pen ring       ~~~ = pen stroke under the section in view
```

- A "Skip to content" link is the first focusable element, visible on focus.
- **Wordmark** (direction "B", ticket #39): a "J" monogram in a 32 px `PenRing`, then "JobPilot" in Alegreya 700 (`lead`), in Ink. The monogram is decorative (`aria-hidden`), so the link's name stays "JobPilot". It links to `/`.
- Desktop shows the in-page links "How it works" and "How it's built". Mobile drops them, because the page is one scroll and it has no hamburger menu.
- **You are here:** the link of the landing section in view carries the pen stroke and `aria-current="location"`. "In view" means the section crosses a line 40% down the viewport, so no link is marked at the top of the page, in a section the header doesn't link to (the demo, trust), or below "How it's built". The marker follows scrolling through `IntersectionObserver`.
- The theme toggle is one round button that flips light and dark, showing a moon on a light page and a sun on a dark one ([how it works](components.md#theme-toggle)).
- **Header controls are small** so they sit beside the links: the toggle is a 32 px circle and "Sign up" is 32 px tall. Both keep a tap target of at least 44 px.
- "Log in" is a text link to `/login`; "Sign up" is the primary button to `/signup`.

### Hero

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| Know why a job fits           |   | Know why a job fits you,                  (h1, max ~820 px)   |
| you, line by line.            |   | line by line.                                                |
|                               |   |                                                              |
| Lead paragraph                |   | Lead paragraph (60ch)                                        |
| [Sign up]                     |   | [Sign up]   Try the demo                                     |
| Try the demo                  |   | Accounts open soon.                                          |
| Accounts open soon.           |   |==== desk band with the demo starts within the first screen ==|
+-------------------------------+   +--------------------------------------------------------------+
```

| Element | Copy |
|---|---|
| h1 | Know why a job fits you, line by line. |
| Lead | JobPilot reads your experience and every job posting you save, scores how well each one fits, and shows the lines of your experience behind the score. |
| Primary button | Sign up (to `/signup`) |
| Text link | Try the demo (jumps to the demo section) |
| Note (`caption`) | Accounts open soon. |

On desktop the top of the demo is visible in the first 1280 × 800 screen, so the highlighter is the first thing that moves.

### Demo

The demo sits on the full-width **Desk** band with a 1px Rule top border, with no framing box. The section id is `demo`.

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| Try it on a sample resume     |   | Try it on a sample resume                                    |
| Intro                         |   | Intro (68ch)                                                 |
| Sample data note              |   | Sample data note                                             |
| Job posting                   |   | Job posting                                                  |
| [o Kettleby Freight, Senior…] |   | [o Kettleby Freight ] [  Fernhollow Health ] [  Pebblewick ] |
| [  Fernhollow Health, Full…]  |   |                                                              |
| [  Pebblewick Games, iOS…]    |   | (86) Strong match              +--- Tal's experience ----+   |
|                               |   |      Match score 86 out of 100 | |#Line 1 ######## 1   |   |
| (86) Strong match             |   | Match reasons                  | |#Line 2 ######## 2   |   |
|      Match score 86 out of 100|   | 1. ...                         | |#Line 3 ######## 3   |   |
| Match reasons                 |   | 2. ...                         | | Line 4               |   |
| 1. ...  2. ...                |   | Not in Tal's experience: ...   | |#Line 5 ######## 4   |   |
| Not in Tal's experience: ...  |   |                                | |#Line 6 ######## 3   |   |
| +--- Tal's experience ------+ |   | pen margin note  ~~~>          +-------------------------+   |
| | |#Line 1 ####### 1        | |   |                                 (sheet turned -0.6°)          |
| | ...                       | |   |                                                              |
| +---------------------------+ |   |  (86) = pen ring   |# = Pen rule + highlighter   1 = reason  |
+-------------------------------+   +--------------------------------------------------------------+
```

**Structure:**
- The Job posting picker is a native radio group: `<fieldset>` with `<legend>Job posting</legend>`, styled as choices on Sheet.
  - Choices have a Rule border and `sm` radius; the selected one has a 2px Pen border.
  - Arrow keys move between postings. Desktop lays them out in three columns, mobile stacks them.
  - Each choice shows the company in bold, the job title beneath and the posting's summary in Graphite `caption` (added in #30).
- **Result column** (desktop 5/11 of the width):
  - The pen ring with the score.
  - The word in `lead` 700 (Strong match, Partial match, Weak match), with "Match score N out of 100" in Graphite beneath.
  - "Match reasons" as a bold label, then an ordered list. A reason's number is the number shown on the Experience lines it cites.
  - When the posting asks for something Tal lacks, a final line reads "Not in Tal's experience: …". Match reasons always cite, as the glossary requires, so gaps are never listed as Match reasons.
- **Experience sheet** (desktop 6/11 of the width):
  - Heading "Tal's experience" (Sans 700, `small`), then the six lines in `experience`.
  - Cited lines show the highlighter, the Pen start-edge rule and a superscript reason number. A line cited by two reasons shows both numbers.
  - On mobile the sheet sits below the result.
- **Score words** come from bands: strong is 70–100, partial is 40–69, weak is 0–39.
- **Pen margin note:**
  - Desktop only, under the reasons, pointing at the sheet.
  - Set in Alegreya italic in Pen, rotated −2°: "every line is real, nothing invented".
  - It's decorative, so it gets `aria-hidden="true"`. Its message also appears in the trust section.
- **Live region** (`aria-live="polite"`), updated on each change: "Kettleby Freight, senior backend engineer: match score 86 out of 100, strong match, 4 match reasons.", followed by each numbered reason and any "Not in Tal's experience" line (added in #30).
- **Cited lines for screen readers:** each is a `<mark>`, and its superscript is read as "Cited by match reason N." (#30).

| Element | Copy |
|---|---|
| h2 | Try it on a sample resume |
| Intro | Tal Arbel is a fictional backend developer. Pick a job posting to see how well it matches Tal's experience, and which lines back each reason. |
| Note (`caption`) | Sample data. Tal and all three companies are made up. |
| Picker legend | Job posting |
| Sheet heading | Tal's experience |
| Reasons label | Match reasons |
| Gap line | Not in Tal's experience: {items, comma-separated} |
| Margin note | every line is real, nothing invented |

### How it works

The section id is `how-it-works`. It's a genuine sequence (decide, then tailor, then track), so it's the one place with numbered steps, rendered as an ordered list.

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| What JobPilot does for you    |   | What JobPilot does for you                                   |
| (1) Decide where to apply     |   | (1) Decide where…   (2) Tailor your…     (3) Track every…    |
| text                          |   | text                text                 text                |
| (2) Tailor your resume        |   |                     +- bullet sample -+                     |
| text                          |   |                     | From: #line 2#  |                     |
| +- bullet sample -----------+ |   |                     +-----------------+                     |
| (3) Track every application   |   |                                                              |
| text                          |   |  (n) = number in a static pen ring                           |
+-------------------------------+   +--------------------------------------------------------------+
```

| Element | Copy |
|---|---|
| h2 | What JobPilot does for you |
| Step 1 h3 | Decide where to apply |
| Step 1 text | Save a job posting and get a match score from 0 to 100, with reasons that each point at a line of your experience. |
| Step 2 h3 | Tailor your resume |
| Step 2 text | Get resume bullets rewritten for that posting. Each one cites the experience it came from. |
| Step 2 sample (on Sheet, `sheet` shadow) | Cut a checkout API's response time by 80% with query indexes and caching. |
| Sample citation (`caption`) | From: *Cut checkout API latency from 900 ms to 180 ms…* (the quoted line is highlighted, because it is evidence) |
| Step 3 h3 | Track every application |
| Step 3 text | Connect Gmail, and JobPilot updates each application as replies arrive: applied, next round, offer, rejected or withdrawn. |

### Trust

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| Your data stays yours         |   | Your data stays yours                                        |
| ----------------------------- |   | ------------------------------------------------------------ |
| Your own AI key, encrypted    |   | Your own AI key…    Gmail, read-only     Nothing invented    |
| text                          |   | text                text                 text                |
| ----------------------------- |   |                                                              |
| Gmail, read-only  ...         |   | This site sets no cookies and runs no analytics.             |
+-------------------------------+   +--------------------------------------------------------------+
```

Three plain statements under a single Rule divider, with no icons and no cards. On mobile each statement has its own Rule above it.

| Element | Copy |
|---|---|
| h2 | Your data stays yours |
| h3 | Your own AI key, encrypted |
| Text | JobPilot runs on an API key you bring from the AI provider you choose. It's encrypted before it's stored and used only for your requests. |
| h3 | Gmail, read-only |
| Text | JobPilot asks for read-only access to find replies about your applications. It can't send, delete or change your email. |
| h3 | Nothing invented |
| Text | Every match reason and tailored bullet must cite your experience. If there's no line to point to, JobPilot doesn't say it. |
| Closing line (Graphite) | This site runs no analytics. Its only cookie keeps you logged in. |

Every claim here must stay true. If the product changes (for example the Gmail scope), update this copy in the same PR.

### How it's built

The section id is `how-its-built`. It's for engineers reviewing the project.

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| How it's built                |   | How it's built                                               |
| Intro                         |   | Intro (68ch)                                                 |
| [Browser]                     |   | [Browser] -> [API] -> [Postgres]      | Stack                |
|     v                         |   |              |          ^ v           | - Go with chi, pgx   |
| [API] ...  (diagram redrawn   |   |              v          [Worker]      | - ...                |
|  top to bottom)               |   |       [AI provider, Gmail] <-'        | Read the source on   |
| Stack list                    |   |                                       | GitHub               |
| Read the source on GitHub     |   |                                       |                      |
+-------------------------------+   +--------------------------------------------------------------+
```

**Rules for this section:**
- **No version numbers in the copy or the diagram**, so it doesn't go stale while the app is built.
- **The diagram mirrors [docs/ARCHITECTURE.md](../ARCHITECTURE.md). Change both together**, and the ticket that builds this section re-checks it against that file.
- **Unbuilt parts are labelled.** The worker is drawn with a dashed outline and labelled "in progress" until it ships.
- **The diagram is an in-house inline SVG**, drawn in Ink on Sheet boxes (`sm` radius), with an accessible name and a text equivalent: the intro paragraph plus the stack list.
- **Layout:** the diagram runs left to right on desktop (7/11 of the width) and top to bottom on mobile.

| Element | Copy |
|---|---|
| h2 | How it's built |
| Intro | For engineers reviewing the project. A Go API and a background worker share one Postgres database with pgvector, so one query can find the parts of your experience closest to a job posting. The React frontend uses no UI component libraries. |
| Diagram boxes | Browser (React, TypeScript) · API (Go, chi, pgx) · Postgres (with pgvector) · Worker (Go, in progress) · AI provider, Gmail (your key, read-only) |
| Stack label | Stack |
| Stack list | Go with chi and pgx; Postgres with pgvector; React and TypeScript, built with Vite; Tailwind CSS, no UI component libraries; Vitest, Playwright and axe for testing |
| Link | Read the source on GitHub |

### Final call to action

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| Apply where you fit,          |   | Apply where you fit, with proof.        (serif 700, ~56 px)  |
| with proof.                   |   | Note text                                                    |
| Note text                     |   | [Sign up]   Read the source                                  |
| [Sign up]                     |   |                                                              |
| Read the source               |   |                                                              |
+-------------------------------+   +--------------------------------------------------------------+
```

| Element | Copy |
|---|---|
| Heading (h2, styled between h2 and h1: 36 → 56 px, serif 700) | Apply where you fit, with proof. |
| Text (`lead`) | Accounts open soon. You can see the sign-up form now; nothing is stored yet. |
| Primary button | Sign up |
| Text link | Read the source (to the GitHub repository) |

### Footer

The footer sits on the **Desk** surface with a 1px Rule top border.

```
Mobile                              Desktop
+-------------------------------+   +--------------------------------------------------------------+
| JobPilot                      |   | JobPilot                       JobPilot        Legal         |
| Summary line                  |   | Summary line (36ch)            How it works    Privacy       |
|                               |   |                                Try the demo    Terms         |
| JobPilot        Legal         |   | Built by                       Sign up         Accessibility |
| How it works    Privacy       |   | Idan Yossifov  (pen stroke)    Log in                        |
| Try the demo    Terms         |   | GitHub  LinkedIn                                             |
| Sign up         Accessibility |   | ------------------------------------------------------------ |
| Log in                        |   | No cookies, no analytics. Open source…        Back to top    |
|                               |   +--------------------------------------------------------------+
| Built by                      |
| Idan Yossifov (pen stroke)    |
| GitHub  LinkedIn              |
| ----------------------------- |
| No cookies, no analytics. …   |
| Back to top                   |
+-------------------------------+
```

- Every footer link is on its own row with a tap target of at least 44 px tall.
- Group labels are plain bold text, not all-caps.
- The signature is Alegreya italic at 24 px with a static Pen stroke under it (decorative, `aria-hidden`).
- There is no Hebrew link in the footer (the author's call in #31): the English accessibility statement links to the Hebrew one.
- The footer, header and skip link are English, so they carry `lang="en" dir="ltr"` and stay left to right on the Hebrew page.
- The footer is wrapped in a `<footer>` landmark, and each link group is a `<nav>` with an accessible name matching its label.

| Element | Copy |
|---|---|
| Wordmark | JobPilot |
| Summary | Decide where to apply, tailor your resume from your real experience, and track every application. |
| Group "JobPilot" | How it works · Try the demo · Sign up · Log in |
| Group "Legal" | Privacy · Terms · Accessibility |
| Credit | Built by / Idan Yossifov, with links "GitHub" and "LinkedIn" |
| Bottom line (`caption`, Graphite) | No analytics, and only a cookie to keep you logged in. Open source under the MIT licence. |
| Bottom link | Back to top |

## Signup and login

Approved by the author on 2026-12-04 (ticket #28). The two pages are one form with different words, start-aligned on Paper in a column 36ch wide (`max-w-note`). The form isn't framed: a [Surface](components.md#surface) is only for paper.

```
+------------------------------------+
| Sign up                       (h1) |
| ~~~~~~~                            |  <- pen stroke
| Intro                              |
| Email                              |
| [                                ] |
| (!) Enter your email address.      |  <- only when wrong
| Password                           |
| At least 8 characters.             |  <- hint, signup only
| [                                ] |
| [Sign up]  <~~ nothing leaves this |  <- pen margin note
|                page                |
| +--------------------------------+ |
| | status, after a valid submit   | |
| +--------------------------------+ |
| Have an account? Log in            |
+------------------------------------+
```

| Element | Sign up | Log in |
|---|---|---|
| h1 and button | Sign up | Log in |
| Intro | Accounts aren’t open to everyone yet: for now, only invited emails can sign up. | Password reset isn’t available yet. If you can’t log in, write to *contact email*. |
| Labels | Email · Password | Email · Password |
| Password hint | At least 8 characters. | none |
| Line under the form | Have an account? Log in | New to JobPilot? Sign up |
| Margin note beside the button | invited emails only, for now | welcome back |
| Button while the request runs | Signing up… | Logging in… |
| After a valid submit | The app, at the page asked for (`?next=`), or the Experience page | the same |

| Error | Message |
|---|---|
| Empty email | Enter your email address. |
| Malformed email | Enter an email address like name@example.com. |
| Empty password, signup | Enter a password. |
| Empty password, login | Enter your password. |
| Password under 8 characters, signup only | Use at least 8 characters. |
| Wrong email or password (one message for both), login | That email and password don’t match an account. Check both and try again. |
| Email not invited, signup | Accounts aren’t open yet. For now, only invited emails can sign up. |
| Email has an account, wrong password, signup | We couldn’t sign you up with these details. If you already have an account, log in. |
| No answer from the API | JobPilot didn’t answer. Check your connection and try again. |

- **Pen touches** (the author found the first version, without them, too plain): a `PenStroke` under the h1, as wide as its words, and a margin note in Alegreya italic, Pen, turned −2°, with a `PenArrow` pointing back at the button. The note is decorative (`aria-hidden`), because the intro says the same.
- **Errors are a reviewer's note:** Alegreya italic in Error, turned −1°, under the field, after a `PenAlert` (an exclamation mark in a pen ring) whose ring draws itself once (`mark`; already drawn under reduced motion). The field's box doesn't change: the author rejected a red border, and a circle or stroke on the box.
- **When errors appear:** on submit. While typing, a shown error updates and clears once the value is right; typing never raises a new one.
- **Focus and announcement:** a failed submit moves focus to the first invalid field and announces every error.
- **Autocomplete:** signup uses `email` and `new-password`; login uses `username` and `current-password`, so password managers save and fill them.
- **A problem with the whole form** (the API refused, or didn’t answer) is a red-pen note in the status area, under the form, with the same `PenAlert`. No field is marked, and typing clears it.
- **Accounts (#53):** a valid submit goes to the API. The margin note no longer says "nothing leaves this page", because something now does.

## Experience pages

Added in #58. The signed-in reader's Experience documents, each split into the Experience lines that match reasons will cite. All under `/app/experience`, in the app layout, start-aligned at the prose measure.

| Page | What it shows |
|---|---|
| `/app/experience` | h1 "Experience", an intro, "Add an experience document" (primary), then "Search your experience" (only when there are documents), then "Your documents": one row per document, newest first, between Rule dividers. Each row: the title as a standalone link, then in Graphite "Resume, added 3 December 2026" (", replaced …" after a replace) and the lines' progress ("12 lines, all waiting to be processed."), with "Process again" (`TextButton`) when some failed |
| `/app/experience/new` | h1 "Add an experience document". The form: Title (hint), Kind (two radio choices styled like the demo's posting choices, "Resume" preselected), "Upload a file (optional)", Text (a textarea), "Add document" and "Cancel" |
| `/app/experience/:id` | "← All experience", h1 the document's title, its dates, the progress sentence (then, when lines failed, why and "Process again"), "Replace with a new version" (primary) and "Delete" (`TextButton`), then the **lines sheet** |
| `/app/experience/:id/replace` | h1 "Replace “title”", the same form, filled with the current version |

- **Lines sheet:** a `Surface` titled "Lines JobPilot found". Each run of lines under one heading gets the heading as an h3 (Sans bold `small`), then the lines in serif `experience`. Each line starts with a small mark: a dashed Graphite circle (waiting to be processed), a Graphite tick (processed) or an Ink exclamation mark (couldn’t be processed). A legend at the top right explains the marks on the sheet. They are decorative: the sentence above the sheet gives the counts, and a failed line says "Couldn’t be processed" under its text. Lines aren't highlighted: the Highlighter means *cited*, and nothing cites them yet.
- **Processing** (#59): while lines are waiting, the list and the document page ask the API again every 1.5 seconds and update in place. Screen readers hear only the outcome ("“Resume”: all 12 lines are processed."), not every count on the way, and nothing if the page opened after processing. A failure's reason appears once above the actions, in plain body text: Error red stays for form errors. "Process again" gives way to the progress sentence, which takes focus.
- **Search** (#60): a `search` form with one field, "What to look for", and "Search". The outcome is said in a status region: "7 lines for “led a team”, nearest first.", and, when some lines aren't processed, how many the search didn't cover. The lines follow on a `Surface`, "Nearest lines": each line in serif `experience`, its heading in Graphite, "In *document*, also in *documents*" with links (more than three fold into a `<details>`), and "Similarity 0.87". A caption says what similarity means, and that the nearest lines appear even when none is close. It's a plain number with two decimals, never a percentage or a ring, so it can't be mistaken for a match score. Results aren't highlighted: the Highlighter means *cited*.
- **Search states:** nothing typed, or over 500 characters: a red-pen error at the field. Nothing processed yet: why there's nothing to search. A failure takes the results' place as a red-pen note, with the model's own reason when it gave one. The query isn't kept in the address, because it can be as personal as the resume.
- **Upload reads into the text box:** choosing a .txt or .md file fills Text (and Title, from the file name, if empty), so the reader sees and can fix what JobPilot will split. The API only ever receives text. A wrong type, a file over 100 KB, or a file that isn't plain text is a red-pen error at the file field.
- **Delete** asks first, in a native modal `<dialog>`: "Delete “title”?", "Its 12 lines go with it. You can’t undo this.", then "Delete document" (primary) and "Keep it", which has focus. Escape closes it and focus returns to "Delete". Afterwards the list says "Deleted “title”."
- **States:** loading ("Loading your experience…") and every outcome after a save or delete are said in a status region kept mounted on the page. Empty: "No experience yet", what to add first, "Add your resume" with the pen margin note "start here". Load failure: "JobPilot didn’t answer…" and "Try again". A session that ended elsewhere: "You’re no longer logged in. Log in again", back to this page. Another user's document, or a deleted one: "Document not found", the API's answer for both.
- **Long content:** titles, headings and lines break anywhere rather than overflow (a pasted URL), so the pages reflow at 320 px.
- **Words:** "experience document", "line", "resume", "project write-up". Never "chunk", "file" for a document, or "upload" as a noun.

## Job posting pages

Added in #79. The signed-in reader's saved Job postings, under `/app/postings`, in the app layout, start-aligned at the prose measure. The app header gains "Job postings" between Experience and Settings; it stays marked on the postings' subpages. They follow the Experience pages' patterns and reuse their components; only the words and fields differ.

| Page | What it shows |
|---|---|
| `/app/postings` | h1 "Job postings", an intro, "Add a job posting" (primary), then "Your job postings": one row per posting, newest first, between Rule dividers. Each row: the title as a standalone link, the company, then in Graphite "Saved 3 December 2026" (", corrected …" after a correction) |
| `/app/postings/new` | h1 "Add a job posting". The form: Company, Title (hint), "Link (optional)" (hint), "Text of the job posting" (a textarea), "Save job posting" and "Cancel" |
| `/app/postings/:id` | "← All job postings", h1 the title, the company in bold, its dates, "Open the job posting at *host*" (a link that opens in a new tab), "Correct this job posting" (primary) and "Delete" (`TextButton`), then the **text sheet** |
| `/app/postings/:id/edit` | h1 "Correct “title”", the same form, filled with what is saved |

- **Text sheet:** a `Surface` titled "Text of the job posting", the text in serif `experience`. It is untrusted, so it is a text node and never HTML; line breaks are kept (`whitespace-pre-wrap`) and long unbroken words wrap. Nothing is highlighted: nothing cites it.
- **Link:** stored and shown, never fetched. Only `http` and `https` addresses are accepted (by the form and by the API), and one that isn't is not made clickable. It opens in a new tab with `rel="noopener noreferrer"`, and the link says so for screen readers ("(opens in a new tab)").
- **Room for the match:** the match (#81) goes on the posting's page between the actions and the text sheet, and its score and sorting (#85) on the list. Until then the pages say nothing about a match.
- **Delete** uses the shared `ConfirmDelete` dialog: "Delete “title at company”?", "The job posting and its text go. You can’t undo this.", "Delete job posting" and "Keep it". Afterwards the list says "Deleted “title at company”."
- **States:** the same as the Experience pages: "Loading your job postings…" in a status region, "No job postings yet" with "Add your first job posting" and the margin note, load failure with "Try again", a session that ended elsewhere, and "Job posting not found" for another user's posting and a deleted one.
- **Words:** always "job posting", never "job" or "listing".

## Legal pages

Approved by the author on 2026-12-04 (ticket #31). `/privacy`, `/terms`, `/accessibility` and the Hebrew statement at `/he/accessibility` share one layout (`pages/legal/LegalPage.tsx`), start-aligned on Paper with the text at the prose measure (68ch).

```
+------------------------------------------+
| Privacy policy                      (h1) |
| ~~~~~~~~~~~~~~                           |  <- pen stroke
| (Draft) A lawyer reviews this page …     |  <- "Draft" ringed in pen
| Last updated: 4 December 2026            |  <- small, Graphite
| הצהרת הנגישות בעברית                     |  <- statements only: small inline link
|                                          |
| Intro paragraph                          |
| Section heading (h2)                     |
| Paragraphs and bulleted lists            |
+------------------------------------------+
```

- **Draft notice:** the word "Draft" (Hebrew "טיוטה") in Alegreya italic, Pen, inside a hand-drawn `PenOval`, like a reviewer marking a page, then "A lawyer reviews this page before JobPilot launches. Until then, it isn’t final." It stays until the lawyer's review.
- **Language link:** each statement links to the other as a small (`small`) inline link under the date, with `lang`, `hreflang` and `dir`. It isn't a focal point (author's call).
- **Hebrew route:** `/he/accessibility`. A language prefix leaves room for more Hebrew pages without renaming this one.
- **The Hebrew page** sets `lang="he" dir="rtl"` on `<html>`; its content mirrors through logical properties. The English header, footer and skip link stay left to right.
- **Facts** (operator, contact, coordinator, date) live once in `pages/legal/legal.ts`. Operator and coordinator: Idan Yossifov; contact by email and phone; terms under Israeli law with the Tel Aviv-Yafo courts. The privacy policy's hosting line is a bracketed placeholder until the site is hosted.
- **Keep the copy true.** The privacy policy describes the site as it is (nothing collected, the `theme` key in local storage). Update it, and the date, before anything starts collecting data. The two statements say the same; change them together.

## Demo data

The demo is entirely client-side with scripted data. The job seeker and all three companies are fictional.

**Job seeker:** Tal Arbel, a backend developer.

**Tal's experience** (ids in brackets):

1. [e1] Built the order-tracking service for a regional grocery delivery app in Go and Postgres.
2. [e2] Cut checkout API latency from 900 ms to 180 ms by adding query indexes and a read cache.
3. [e3] Led a team of four engineers across Tel Aviv and Lisbon for 18 months.
4. [e4] Wrote the accessibility test suite for the company's React design system.
5. [e5] Ran weekly on-call for the payments service and wrote its incident runbooks.
6. [e6] Mentored two junior developers through their first production releases.

**Job postings** (Kettleby Freight is selected by default):

| Company | Title | Summary | Match score | Match reasons (cited ids) | Not in Tal's experience |
|---|---|---|---|---|---|
| Kettleby Freight | Senior backend engineer | Go services for shipment tracking on Postgres, an on-call rotation, and leading a small team. | 86, strong | 1. Has built a tracking service in Go and Postgres (e1) · 2. Has made a slow Postgres-backed API fast (e2) · 3. Has led a small team across time zones (e3, e6) · 4. Has run on-call and written runbooks (e5) | none |
| Fernhollow Health | Full-stack engineer | A patient portal in React, built to WCAG accessibility standards and deployed on Kubernetes. | 58, partial | 1. Has tested a React design system for accessibility (e4) · 2. Has built backend services like the portal needs (e1) | Kubernetes |
| Pebblewick Games | iOS developer | Swift and mobile game development for a casual games studio. | 21, weak | 1. Has mentored junior developers, which the posting values (e6) | Swift, iOS, game development |
