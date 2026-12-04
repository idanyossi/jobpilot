# Accessibility, privacy and performance audit

**Date:** 2026-12-04 (ticket #32, spec #1). **Target:** WCAG 2.2 AA, which covers IS 5568.

**Routes:** `/`, `/signup`, `/login`, `/privacy`, `/terms`, `/accessibility`, `/he/accessibility` and the 404 page. `/style-guide` (development only) gets the same browser checks.

This is a developer's review, not an outside expert's. **No screen reader and no real phone were used**, and nobody with a disability has tested the site.

## Automated checks (run by CI)

| Check | Where | Browsers |
|---|---|---|
| axe (WCAG 2.2 AA tags), light and dark, 375 px and 1280 px | `e2e/layout.e2e.ts` | Chromium |
| Tab reaches every control, in order, with a visible ring; light and dark, 375 px and 1280 px | `e2e/layout.e2e.ts` | Chromium, Firefox |
| No sideways scroll at 375 px and 1280 px, light and dark | `e2e/layout.e2e.ts` | all three |
| No sideways scroll at 320 px, with 200% text, and with wider text spacing | `e2e/layout.e2e.ts` | all three |
| No request leaves the site's origin, no cookie, nothing stored but `theme` | `e2e/privacy.e2e.ts` | all three |
| Forced colours (Windows contrast themes) | `e2e/forced-colors.e2e.ts` | Chromium |
| Every route is on the checked list | `build-tests/routes.test.ts` | |
| The style guide is not in the production build | `build-tests/production-build.test.ts` | |

The style guide was also opened on the production build (`vite preview`): it shows the 404 page.

WebKit is left out of the Tab checks because Playwright's WebKit does not Tab to links, so **keyboard use in Safari is not verified**.

## Lighthouse

Lighthouse 13.7.0, headless Chromium, against the production build served by `vite preview` on a developer machine. Performance, accessibility and best practices are 100 / 100 / 100 on every public route, with both the mobile and the desktop preset. A deployed host will differ, so run it again after deployment.

Before the font preload, `/` scored 94 for mobile performance (layout shift 0.148) and `/privacy` 97 on desktop (0.107). Layout shift is now at most 0.011.

## Manual review

| Criteria | Result |
|---|---|
| 1.1.1 Non-text content | Pen marks and icons are hidden from assistive tech; the architecture diagram has a text alternative. |
| 1.3.1, 1.3.2 Structure and order | One h1 per page, ordered headings, landmarks, lists, `<fieldset>`, labelled fields. "Match reasons" is a bold label naming its list, not a heading. |
| 1.3.4, 1.3.5 Orientation, input purpose | Nothing locks orientation; both forms set `autocomplete`. |
| 1.4.1 Use of colour | Cited lines have a start rule and reason numbers; the selected posting has a checked radio and a thicker edge. |
| 1.4.3, 1.4.11 Contrast | Token pairs are unit tested in both themes. |
| 1.4.4, 1.4.10, 1.4.12 Resize, reflow, spacing | Pass, now tested. The style guide's table scrolls in its own box, which reflow allows for tables. |
| 1.4.13 Content on hover | Only the theme toggle's native tooltip. |
| 2.1.1, 2.1.2 Keyboard, no trap | Pass. Hovering a Match reason only re-emphasises what the numbers on each line already say. |
| 2.2.2, 2.3.1 Moving content, flashing | No motion lasts 5 s; nothing flashes. Reduced motion zeroes every duration. |
| 2.4.1, 2.4.2 Bypass, titles | Skip link; every route sets its title. |
| 2.4.3 Focus order | Fixed: "Back to top" left focus on the footer link. |
| 2.4.4–2.4.7 Link purpose, ways, headings, focus visible | Pass. Every page is reachable by links; the Hebrew statement through the English one. |
| 2.4.11 Focus not obscured | No sticky or overlapping content. |
| 2.5.3, 2.5.7, 2.5.8 Label in name, dragging, target size | Pass. Fixed: "Log in" and "Terms" were under the design's own 44 px (still above WCAG's 24 px). |
| 3.1.1, 3.1.2 Language | The Hebrew page is `lang="he" dir="rtl"`; English parts on it, and the Hebrew link on the English one, carry their own `lang`. |
| 3.2.1–3.2.4, 3.2.6 Predictable, consistent | Header and footer are the same everywhere; no change on focus. |
| 3.3.1–3.3.4, 3.3.7, 3.3.8 Errors, authentication | Errors are in words, tied to their fields and announced; passwords can be pasted and filled. |
| 4.1.2, 4.1.3 Name, role, value; status messages | Native controls; the demo and forms use `role="status"`. |

## Issues found and fixed

1. **The landing page went blank in a window with no height** (a hidden or background frame): the header built an invalid `IntersectionObserver` margin and threw.
2. **Cited Experience lines were invisible in forced colours**, and uncited lines gained a rule that made them look cited.
3. Primary buttons had no edge in forced colours.
4. "Back to top" scrolled up but left keyboard focus at the bottom of the page.
5. A link to the page already shown (for example the wordmark on `/`) did nothing.
6. "Log in" and "Terms" had tap targets narrower than 44 px.
7. Late font swaps shifted the layout (the Lighthouse scores above).
8. A second local `task ci` failed on Prettier reading Playwright's output.

## The Firefox focus flake on the style guide

The Tab check meant to wait for the focus ring but never did: its wait function returned an object, which always counts as done, so it looked once, immediately. On the style guide, by far the longest page, Firefox under load can apply the scroll to a newly focused element after that look. The check now waits up to 2 s for a ringed element on screen, and reports the outline and position if it never comes.

Under a deliberately heavy load (16 parallel workers) one run also showed an element still off screen 700 ms after Tab. That was not seen again in 160 walks at 8 workers with the fix, and CI runs with far fewer. If it returns, the failure message will say so.

## Accepted deviations

- **Theme control:** spec #1 asks for light / dark / system. The author chose a single light/dark button in #39. System stays the default, and a click that lands on the system's theme removes the override.
- **No Hebrew link in the footer** (author's choice, #31).
- Legal pages remain drafts until a lawyer reviews them, and the Hebrew text awaits a native speaker's review.

## Not verified

- Screen readers (NVDA, JAWS, VoiceOver, TalkBack).
- Real devices, Safari's keyboard behaviour, and a real Windows contrast theme (emulated only).
