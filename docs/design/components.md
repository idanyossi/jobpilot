# Components

JobPilot's in-house components, built on native HTML ([ADR-0002](../adr/0002-no-ui-component-libraries.md)) and styled with [tokens](tokens.md) only. The code in `frontend/src/components/` is the source of truth; this document says what each one is for and when to use it. Each component also appears in the style guide (`/style-guide`, development only).

All components use tokens only and native elements. Tap targets are at least 48 px tall, and every interactive one shows the standard focus ring (2 px Pen outline, 2 px out) in both themes. A `className` you pass is added to the component's own; use it for layout (margins, size), not to restyle.

| Component | Use it for |
|---|---|
| [Button and ButtonLink](#button-and-buttonlink) | The one main action in a view |
| [TextLink](#textlink) | Every other link |
| [Surface](#surface) | A sheet of paper lying on the page |
| [Icons](#icons) | Small inline marks next to text or in a control |
| [Pen marks](#pen-marks) | The ring round a number, the stroke under the signature |
| [Theme toggle](#theme-toggle) | Light / Dark / System, in the header |
| [Container](#container) | The content width and gutters |
| [Page layout](#page-layout) | Skip link, header, main and footer around every page |
| [Match demo](#match-demo) | The landing page's interactive demo |

## Button and ButtonLink

[`Button.tsx`](../../frontend/src/components/Button.tsx). One style, the **primary** button: Paper on Pen, Ink on hover, `sm` radius, bold `small` text, 48 px tall.

- **`Button`** is a `<button>`, for an action on this page (submit a form, play a sample). Its `type` is `button` unless you pass `submit`.
- **`ButtonLink`** is a real link that looks the same, for going to another page ("Sign up"). Pick by what happens, not by how it looks.

**When to use it:** for the one thing you most want the reader to do. Anything secondary is a text link. There is no secondary or outline button: add one here, with its reason, if a screen needs it. A disabled style arrives with the first form that needs one.

## TextLink

[`TextLink.tsx`](../../frontend/src/components/TextLink.tsx). Ink text, underlined at rest ([the link rules](README.md#links)). Pass `to` for a page of this app, or `href` for another site or an anchor.

| Variant | When |
|---|---|
| `inline` (default) | In running text: a permanent 2px Pen underline. A plain `<a>` already looks like this. |
| `standalone` | A link on its own row (header, footer): 48 px tall, with room for an icon. A Rule underline that gives way to a pen stroke on hover and focus. |

- **Current section:** pass `aria-current="location"` to a standalone link to keep its stroke drawn. The header does this.
- **How it moves:** CSS only (`.pen-link` in `index.css`). The draw is a `clip-path` opening on the stroke; on a right-to-left page the stroke is mirrored, so it opens from the right.

The one link without an underline is the header's "JobPilot" wordmark, which is a logo.

## Surface

[`Surface.tsx`](../../frontend/src/components/Surface.tsx). Sheet, `md` radius, 24 px padding, the `sheet` shadow in light and a Rule border in dark. Pass `as="article"`, `"section"` or `"figure"` when the sheet is one of those.

**When to use it:** only for something that reads as a piece of paper: the Experience sheet and the tailored-bullet sample. It isn't a general card; don't build grids of them (README principle 2).

## Icons

[`icons.tsx`](../../frontend/src/components/icons.tsx). Our own inline SVG components: a 24 px grid, a 2 px round stroke, the current text colour.

| Icon | Use |
|---|---|
| `ContrastIcon` | The theme toggle |
| `ArrowUpIcon` | "Back to top" |

Icons are decorative and hidden from assistive tech, so the text or control beside them must carry the name. The default size is `size-6`; a `className` replaces it, so include a size. Draw a new icon here when a screen first needs it.

## Pen marks

[`PenMarks.tsx`](../../frontend/src/components/PenMarks.tsx). Static, decorative marks drawn in Pen.

- **`PenRing`**: a hand-drawn ring laid over a number or letter's box (the header's "J" monogram, the 404 page, the "How it works" step numbers and the demo's Match score). With `draw`, it draws itself once when it mounts (`mark`, ease-out); give it a new `key` to draw it again.
- **`PenStroke`**: the stroke under the "Built by" signature and under a hovered, focused or current standalone link. It stretches to the width of its box and stays 2 px thick.
- **`PenArrow`**: a short arrow for a margin note, pointing toward the inline end (mirrored on an RTL page). Used after the demo's "every line is real, nothing invented".

## Container

[`Container.tsx`](../../frontend/src/components/Container.tsx). `max-w-content` (72rem), centred, with a 16 px gutter that grows to 32 px from `md`. Pages put their content in one; a full-width band (the demo, the footer) puts the Container inside the band.

## Page layout

[`Layout.tsx`](../../frontend/src/components/Layout.tsx) wraps every route (see `routes.tsx`), so a page renders only what goes in `<main>`, inside a [`Page`](../../frontend/src/components/Page.tsx) that sets the title, language and direction.

- **Skip link:** "Skip to content" is first in tab order, parked above the page until focused. It moves focus to `<main>`.
- **Header** ([`SiteHeader.tsx`](../../frontend/src/components/SiteHeader.tsx)): the pen-ringed "J" and serif wordmark (to `/`), from `md` the links "How it works" and "How it's built", the theme toggle, "Log in" and "Sign up". It wraps onto a second row when it doesn't fit. The section in view is marked with `aria-current="location"` by [`useCurrentSection`](../../frontend/src/useCurrentSection.ts) (`IntersectionObserver`, no scroll listener).
- **Main:** takes the spare height, so the footer sits at the bottom of a short page.
- **Footer** ([`SiteFooter.tsx`](../../frontend/src/components/SiteFooter.tsx)): on Desk with a Rule top border. Wordmark and summary, the "JobPilot" and "Legal" link groups (each a named `<nav>`), the "Built by" signature with GitHub and LinkedIn, and "Back to top".
- **After following a link** inside the app, the page scrolls to the top and focus moves to `<main>`, as a full page load would. Back and Forward are left to the browser.
- **Section links:** a link such as `/#how-it-works` scrolls to that section and focuses it instead, from any page; opening such an address does the same. The target needs an `id` and `tabIndex={-1}`.

## Theme toggle

[`ThemeToggle.tsx`](../../frontend/src/components/ThemeToggle.tsx) lets a visitor choose **Light**, **Dark** or **System**.

**When to use it:** once per page, in the header. It sets the theme of the whole page, so it takes no props. It lives in [the layout's header](#page-layout). (The style guide shows more copies; all stay in step.)

**What it's made of:** a native `<select>` with a visually hidden "Theme" label and a half-filled circle icon, in a pill (`rounded-full`, the only pill on the page) with a Rule border on Sheet. It's 48 px tall and at least 48 px wide.

| Width | What shows |
|---|---|
| 640 px and up (`sm`) | The icon and the current choice ("System") |
| Below 640 px | The icon only. The select lies over it, fully transparent, so a tap opens the native picker |

**Accessibility:** the browser provides the keyboard behaviour (Tab to reach it; arrow keys or the first letter of an option to choose) and announces the name "Theme" with the current choice. The focus ring is the standard 2 px Pen outline, drawn on the pill when the select is transparent.

**Why a `<select>`:** it shows the current choice, offers three options in the space of one control (a 375 px header has no room for three segments), and needs no scripting for keyboard or screen-reader support.

### How the theme works

The logic is in [`theme/theme.ts`](../../frontend/src/theme/theme.ts).

- **System** is the default and means "no override": nothing is stored, and CSS follows `prefers-color-scheme`.
- **Light** or **Dark** sets `data-theme` on `<html>` (a rule in `index.css` turns that into `color-scheme`) and is stored in `localStorage` under `theme`. No cookie.
- **Before first paint**, a small inline script in `frontend/index.html` applies the stored choice, so the wrong theme never flashes. It repeats the storage key and values from `theme.ts`: change them together. If a Content Security Policy is added later, it must allow this script (by its hash).
- **Blocked storage** (some private modes): the choice still applies, and lasts until the page is closed.
- **Switching** cross-fades over `duration-base` in browsers with view transitions, and is instant elsewhere and under reduced motion.
- Other open tabs pick up a change when they're next loaded.

## Match demo

[`pages/landing/Demo.tsx`](../../frontend/src/pages/landing/Demo.tsx), with its scripted data in [`demo/demoData.ts`](../../frontend/src/pages/landing/demo/demoData.ts) and its sentences in [`demo/wording.ts`](../../frontend/src/pages/landing/demo/wording.ts). It's the only one of its kind, so it lives with the landing sections rather than in `components/`. Layout and copy: [README.md](README.md#demo).

**What it's made of:**

- **Posting picker:** a native radio group (`<fieldset>` and `<legend>Job posting</legend>`). Each choice is a `<label>` on Sheet: company, title and summary. The selected one has a Pen border and a 1 px Pen ring outside it, so it differs by thickness as well as colour. Each radio is named by company and title, and described by the summary.
- **Result:** the score in a `PenRing` that draws itself, the score word and "Match score N out of 100", then the Match reasons as an ordered list and, if any, the "Not in Tal's experience" line. The ringed number is hidden from assistive tech, because the text beside it says the same.
- **Experience sheet:** a [Surface](#surface) (`section`, named by its "Tal's experience" heading), turned −0.6° from `lg`. A cited line is a `<mark>` (announced as highlighted) with the Highlighter, a 3 px Pen start-edge rule and the reason numbers in superscript. Screen readers hear "Cited by match reason N." in place of the superscript.
- **Live region:** a visually hidden `role="status"` (polite). It's empty on load, and on each change it reads the approved sentence, then every reason and any gap.

**Motion** (CSS in `index.css`, durations from the motion tokens):

- `pen-draw`, `highlighter-sweep` and `result-swap` play when their element mounts. The result and the sheet are keyed by posting, so each new choice replays them.
- The sweep grows from the inline-start edge, staggered by `--sweep-order`.
- Until the demo first scrolls into view, `data-marks="waiting"` pauses them, so the first playthrough is seen. Without IntersectionObserver, or with reduced motion, nothing waits.
- Hovering a Match reason fades the highlight off the lines it doesn't cite. The pen rings the hovered reason's number (`PenRing` with `draw`) and the other reasons fade to Graphite, so the reason shows its link to the sheet. The cursor over the reasons is the arrow, not the text I-beam. Reasons are numbered by hand for this, not by the list marker. This is hover only: reasons aren't controls, so they aren't Tab stops, and the reason numbers on each line carry the same link.
- Reduced motion zeroes every duration, so the marks appear already drawn.

**Tests:** `Demo.test.tsx` through `renderApp('/')`; `e2e/landing.e2e.ts` for keys, axe on every posting in both themes, the non-colour marking and reduced motion.
