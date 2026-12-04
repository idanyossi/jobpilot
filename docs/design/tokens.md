# Design tokens

Every colour, type size, spacing step, radius, shadow and motion value JobPilot uses is a token, defined once in [`frontend/src/styles/theme.css`](../../frontend/src/styles/theme.css). That file is the source of truth; this document explains each token and why it exists. The design behind them was approved in ticket #24 and is described in [README.md](README.md).

To see every token rendered in both themes, run the frontend dev server and open `/style-guide`. The page reads `theme.css` directly, so it can't fall out of step with the code. It isn't included in production builds.

## How the tokens work

- **One definition, Tailwind v4.** The tokens are a Tailwind `@theme` block, so each one is both a CSS variable (`var(--color-pen)`) and a utility class (`text-pen`, `bg-paper`, `p-4`, `rounded-sm`).
- **Only our tokens exist.** Each namespace starts by clearing Tailwind's defaults (`--color-*: initial`), so `bg-blue-500`, `text-xl` or `p-5` don't compile to anything. A raw hex value or a magic pixel number in a component is a bug (README principle 4).
- **Light and dark in one value.** Each colour is written as `light-dark(light, dark)`. The browser picks the value from the `color-scheme` property, which the base styles set to `light dark`, so the page follows the system setting. A manual theme choice sets `data-theme` on `<html>`, and a rule in `index.css` turns that into `color-scheme: light` or `dark` (see [the theme toggle](components.md#theme-toggle)).
  - In development, colours resolve on each element, so the style guide can show both themes side by side.
  - Production CSS supports older Safari through a Lightning CSS polyfill that resolves colours once, on `:root`. So in production a theme applies to the whole page: set `color-scheme` on `<html>` only, and set it with a CSS rule (a class or data attribute), not an inline style, because the polyfill only sees rules in the stylesheet.
- **Every token is always emitted** (`@theme static`), so the style guide can list them all and reduced motion can zero the durations.
- **Logical properties.** Base styles use only logical properties (`padding-inline`, `margin-block`, `border-inline-start`). A test in `src/styles/theme.test.ts` fails if any stylesheet uses a physical one, so a `dir="rtl"` page mirrors with no rework. In components, use Tailwind's logical utilities: `ps-4`, `pe-4`, `ms-*`, `me-*`, `border-s`, `start-0`, `text-start`.

## Colour

| Token | Light | Dark | Why it exists |
|---|---|---|---|
| `paper` | `#F6F7F9` | `#131823` | The page background. A cool white, not cream, so the page reads as printed paper under office light. |
| `sheet` | `#FFFFFF` | `#1B2130` | Surfaces that sit on the paper: the Experience sheet, form fields, Job posting choices. One step brighter than Paper in light, one step lighter in dark, so they lift without a heavy border. |
| `ink` | `#1A2130` | `#E7EAF0` | Body text, headings and the Match score number. Blue-black rather than neutral grey, to match the pen. |
| `graphite` | `#4A5366` | `#A7AFBF` | Secondary text: captions, notes, "Match score N out of 100". Never on Highlighter (3.75:1 in dark). |
| `pen` | `#2440B3` | `#9DB0FF` | The pen: its marks (monogram and score rings, step rings, margin note, signature and link strokes, the start-edge rule on cited lines), the primary button, the focus ring and hover, and the underline of an inline link. Link text itself is Ink. |
| `highlighter` | `#FFE14D` | `#4F4300` | The background of a cited Experience line, and nothing else ("highlight means evidence"). Deep olive in dark so Ink on it stays at 8.16:1. |
| `error` | `#A8201A` | `#FF9D93` | Form errors only: the handwritten note under an invalid field. A reviewer's red pen. Text on Paper (6.79 / 8.88). |
| `rule` | `#7A8396` | `#6B7489` | Derived. Borders of inputs and choices, dividers, the resting underline of nav and footer links. Never text. Tuned to clear 3:1 against Paper, Sheet and Desk. |
| `desk` | `#E6EAF1` | `#0C1018` | Derived. The band behind the demo and the footer: the desk the paper lies on. Never text. |
| `sheet-edge` | transparent | `#6B7489` (Rule) | The edge of a paper surface. In light the `sheet` shadow separates the paper from the desk, so the edge is invisible; in dark the shadow is off and this becomes a Rule border. Use `border border-sheet-edge shadow-sheet` together. It adds no new colour. |

The colour rules (never Graphite on Highlighter, the highlight is never the only signal, every link is underlined at rest, no traffic-light colours for scores) are in [README.md](README.md#colour-rules).

**Contrast is tested.** `CONTRAST_PAIRS` in `src/styles/tokens.ts` lists every pair the design uses, with the WCAG 2.2 AA minimum it needs (4.5:1 for text, 3:1 for borders and other UI parts). A unit test computes each ratio from `theme.css` in both themes and fails if one falls short, and the style guide shows the same table. If you add a colour or a new pair, add it there.

## Type

### Families

| Token | Value | Why |
|---|---|---|
| `font-serif` | Alegreya | Headings, Experience lines, the Match score, the pen margin note and the signature. Drawn from calligraphy, so it matches the pen marks. |
| `font-sans` | Alegreya Sans | Everything else. Drawn alongside Alegreya, so the interface and the "document" share one hand. It's the page default. |

Fallbacks (Georgia, then the system sans) only show while the font files load (`font-display: swap`).

### Weights

`font-normal` (400), `font-semibold` (600) and `font-bold` (700). These are the only weights the shipped files cover; any other weight would be synthesised by the browser.

### Sizes

Sizes are in rem, so they follow the reader's browser font size. Alegreya has a small x-height, so each size sits one step larger than usual; body text is 20 px. Each `text-*` utility sets the line height too, and the headings also set their weight.

| Token | Size | Line height | Face, weight | Use and why |
|---|---|---|---|---|
| `text-caption` | 15 px | 1.45 | Sans 400 | Notes ("Accounts open soon."), the footer's bottom line. The smallest size, still comfortable at Alegreya's x-height. |
| `text-small` | 17 px | 1.5 | Sans 400 / 700 | Labels, buttons, nav, footer links. |
| `text-body` | 20 px | 1.55 | Sans 400 | Running text. The page default. |
| `text-experience` | 19 px | 1.6 | Serif 400 | Lines of Experience on the sheet. A touch smaller and looser than body, like a printed resume. |
| `text-lead` | 24 px | 1.45 | Sans 400 | The hero subhead and the Match score word. |
| `text-h3` | 26 px | 1.25 | Serif 600 | Step and trust headings. |
| `text-h2` | 30 → 40 px | 1.15 | Serif 600 | Section headings. Fluid between 375 and 1280 px wide. |
| `text-cta` | 36 → 56 px | 1.05 | Serif 700 | The final call to action's heading, an h2 styled between h2 and h1. Fluid. |
| `text-h1` | 40 → 76 px | 1.0 | Serif 700, −0.01em | The hero headline. Fluid; tight tracking keeps it a single shape at 76 px. |
| `text-score` | 28 px | 1 | Serif 600 | The number inside the 64 px pen ring. Use with `lining-nums tabular-nums`. |

The base styles apply `text-h1`, `text-h2` and `text-h3` to `<h1>`, `<h2>` and `<h3>`, so a heading is right without classes.

Alegreya's default figures are old-style (descending), which suit running text. The Match score, "N out of 100" and any data use `lining-nums tabular-nums`.

### Line lengths

| Token | Value | Use |
|---|---|---|
| `max-w-prose` | 68ch | Running text. Longer lines get hard to track. |
| `max-w-lead` | 60ch | The hero lead, which is larger. |
| `max-w-note` | 36ch | A short blurb, such as the footer's summary. |
| `max-w-headline` | 51.25rem (820 px) | The hero headline. |
| `max-w-content` | 72rem (1152 px) | The page's content width. |

### Font files and licence

The fonts are served by the app itself, so no font request leaves the site's origin. `index.html` preloads the three faces every page shows first (Alegreya 700, Alegreya Sans 400 and 700), so the text doesn't jump when they arrive; keep that list in step with what pages show first. The files are in `frontend/src/assets/fonts/`, declared in `frontend/src/styles/fonts.css`, and Vite fingerprints them into the build.

- Alegreya 400, 400 italic, 600 and 700, and Alegreya Sans 400 and 700, Latin subset, woff2 (about 140 KB for all six; a page downloads only the weights it uses).
- Taken from Fontsource's npm packages (`@fontsource/alegreya` and `@fontsource/alegreya-sans`, 5.3.0), which repackage the Google Fonts builds. They're committed as files rather than installed as a dependency.
- Licence: SIL Open Font License 1.1, which allows self-hosting and redistribution with the licence. Each family's `OFL.txt` sits next to its files. Copyright The Alegreya Project Authors and The Alegreya Sans Project Authors (Huerta Tipográfica).

The static weights were chosen over Alegreya's variable font because the page needs only four serif styles, and the variable files (about 88 KB for upright and italic) would be downloaded whole even when a page uses one weight.

## Spacing

Spacing uses a 4 px base, restricted to the approved steps. The token name is the multiple of 4 px, so `p-4` is 16 px and `gap-12` is 48 px. No other step compiles, which keeps rhythm consistent without anyone checking by eye.

| Token | Size | Typical use |
|---|---|---|
| `0` | 0 | Resets. |
| `1` | 4 px | Hairline gaps, icon to label. |
| `2` | 8 px | Tight groups. |
| `3` | 12 px | Control padding. |
| `4` | 16 px | Page gutter on mobile, default gap. |
| `6` | 24 px | Between related blocks. |
| `8` | 32 px | Page gutter on desktop. |
| `12` | 48 px | Between groups in a section. |
| `16` | 64 px | Between landing sections on mobile. |
| `24` | 96 px | Large separations. |
| `32` | 128 px | Between landing sections on desktop. |

Tap targets of 44 px have no spacing step of their own: use `min-h-12` (48 px), which meets the 44 px minimum.

## Radius

Radius grows with the size and importance of the surface, rather than one value everywhere.

| Token | Value | Use |
|---|---|---|
| `rounded-none` | 0 | Highlighted lines and single-sided rules, where a curve would look like a sticker. |
| `rounded-sm` | 4 px | Buttons, inputs, Job posting choices, diagram boxes. Just enough to soften. |
| `rounded-md` | 8 px | The Experience sheet and the tailored-bullet sample: paper, slightly curled. |
| `rounded-lg` | 16 px | Reserved for one large framed surface, if a later page needs it. |
| `rounded-full` | 9999 px | The theme toggle only, so it's the one round control on the page. |

## Shadow

| Token | Light | Dark |
|---|---|---|
| `shadow-sheet` | `0 1px 2px rgb(26 33 48 / 0.10), 0 12px 28px -12px rgb(26 33 48 / 0.25)` | none |

There is one shadow, for paper lying on the desk (the Experience sheet and the tailored-bullet sample). A shadow on a dark page reads as a smudge rather than depth, so in dark it's transparent, and `border-sheet-edge` draws a Rule border instead. The inset, drop and text shadow namespaces are cleared.

## Motion

| Token | Value | Use |
|---|---|---|
| `duration-quick` | 120 ms | Hover, press and focus colour changes. Fast enough to feel immediate. It's also the default for any `transition`. |
| `duration-base` | 200 ms | Swapping the Match score word and reasons, the theme switch. Long enough to see what changed. |
| `duration-mark` | 480 ms | The highlighter sweeping across one cited line, the pen ring drawing itself. Slow enough to read as a hand drawing. |
| `delay-stagger` | 80 ms | The delay between consecutive cited lines, so they mark one after another like a reader working down the page. Multiply it for later lines: `calc(var(--duration-stagger) * n)`. It also times a link's underline fading before its pen stroke draws. |
| `ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Things arriving (the sweep, the ring): fast start, gentle stop, like a pen stroke. |
| `ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Things swapping. The default for any `transition`. |

`duration-*` and `delay-stagger` are utilities defined in `src/index.css`, because Tailwind's own `duration-*` only takes numbers; avoid the numeric ones. The `animate-*` namespace is cleared: the demo's ticket adds the highlighter and ring keyframes.

**Reduced motion:** under `prefers-reduced-motion: reduce`, all four durations are 0 ms, so anything built on the tokens appears in its final state and nothing moves.

## Breakpoints

Breakpoints aren't design tokens: the design defines only the 375 px and 1280 px ends, and Tailwind's defaults serve in between (`sm` 40rem, `md` 48rem, `lg` 64rem, `xl` 80rem). The layout uses `sm` (the header's gaps widen) and `md` (32 px gutter, four-column footer).
