import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Forward API calls to the Go server during development.
    proxy: {
      '/api': process.env.JOBPILOT_API_URL ?? 'http://localhost:8080',
    },
  },
})
