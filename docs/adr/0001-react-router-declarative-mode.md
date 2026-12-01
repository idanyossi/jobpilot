# React Router in Declarative Mode only

The frontend uses React Router in Declarative Mode (`<BrowserRouter>` + `<Routes>`), client-side only, pinned to 7.18 or later. In 2026 React Router had many security advisories, and the most severe (including CVE-2026-42211, a remote code execution, and CVE-2026-22030, a CSRF) affected only Framework Mode and its server rendering, not Declarative Mode. Our Go API already owns the server side, so we give up loaders, actions and SSR in exchange for a much smaller attack surface. Dependabot keeps the version current.

## Considered Options

- **Framework Mode**: file-based routes, loaders, SSR. Rejected: most of 2026's advisories were here, and it would duplicate the Go API's role.
- **TanStack Router**: fully type-safe. Rejected: less common in job listings; React Router is the skill worth showing.
