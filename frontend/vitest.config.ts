import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Vitest reuses the app's Vite config (plugins, aliases) and adds the test setup.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // Unit and integration tests live next to the code; build-tests/ checks the
      // production bundle. Playwright tests (e2e/) are never picked up here.
      include: ['src/**/*.test.{ts,tsx}', 'build-tests/**/*.test.ts'],
      setupFiles: ['./src/test/setup.ts'],
      // vi.stubGlobal/vi.spyOn changes are undone after every test.
      unstubGlobals: true,
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
        // Terminal table, plus the same table in a file CI copies into the job summary.
        reporter: ['text', ['text', { file: 'coverage.txt' }]],
      },
    },
  }),
)
