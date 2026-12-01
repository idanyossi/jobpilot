# No UI component libraries; native HTML primitives first

All UI components are written in-house on top of native browser primitives (`<dialog>`, the `popover` attribute, `<details>`, form elements), styled with Tailwind using our own design tokens. Icons are our own inline SVG components and fonts are self-hosted. A UI package is added only when the browser cannot do the job and we would otherwise write 200+ lines of tricky code. This keeps the design language fully our own, keeps the dependency count (and its security surface) small, and makes accessibility our explicit responsibility, which every frontend ticket checks.

## Considered Options

- **shadcn/ui**: fast, but sites built with it look alike, which works against a distinctive design language.
- **Radix UI primitives** for dialogs, menus and tooltips: solid accessibility, but an extra dependency for things modern browsers now provide natively.
