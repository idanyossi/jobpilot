import { defineConfig, devices } from '@playwright/test'

// The full-stack suite: real API and database, started by e2e-fullstack/run.mjs
// (`task e2e:fullstack`), which sets both ports. The faked suite in ./e2e is
// separate (playwright.config.ts).
const web = process.env.E2E_WEB_PORT
const api = process.env.E2E_API_PORT
if (!web || !api) {
  throw new Error('Run this suite with `task e2e:fullstack`: it starts the API and database.')
}

export default defineConfig({
  testDir: './e2e-fullstack',
  testMatch: '**/*.e2e.ts',
  outputDir: './test-results',
  // Tests share one database. Each takes its own account (accounts.ts), so they
  // may run in parallel; a retry would sign the same account up twice, so none.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${web}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run dev -- --port ${web} --strictPort`,
    url: `http://localhost:${web}`,
    reuseExistingServer: false,
    timeout: 60_000,
    // Vite forwards /api to the API of this run.
    env: { JOBPILOT_API_URL: `http://127.0.0.1:${api}` },
  },
  // One browser keeps CI fast; the faked suite covers all three.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
