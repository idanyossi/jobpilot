# Components

JobPilot's in-house components, built on native HTML ([ADR-0002](../adr/0002-no-ui-component-libraries.md)) and styled with [tokens](tokens.md) only. The code in `frontend/src/components/` is the source of truth; this document says what each one is for and when to use it. Each component also appears in the style guide (`/style-guide`, development only).

## Theme toggle

[`ThemeToggle.tsx`](../../frontend/src/components/ThemeToggle.tsx) lets a visitor choose **Light**, **Dark** or **System**.

**When to use it:** once per page, in the header. It sets the theme of the whole page, so it takes no props. It currently sits in a temporary header in `App.tsx`; the page layout ticket moves it into the real one. (The style guide shows a second copy; all copies stay in step.)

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
