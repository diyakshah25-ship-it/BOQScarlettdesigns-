import { defineConfig } from '@playwright/test';

// End-to-end tests run against the production build, served locally.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  use: { baseURL: 'http://127.0.0.1:4179', trace: 'off', viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'npx vite build && npx vite preview --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179',
    timeout: 180_000,
    reuseExistingServer: true,
  },
});
