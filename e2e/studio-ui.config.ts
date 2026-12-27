import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4178';

export default defineConfig({
  testDir: './studio-ui',
  outputDir: '../test-results/studio-ui',
  forbidOnly: !!process.env.CI,
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    cwd: '../packages/studio-ui',
    command:
      'pnpm exec tsc -p e2e && pnpm exec vite build e2e && pnpm exec vite preview e2e --host 127.0.0.1 --strictPort --port 4178',
    url: baseURL,
    timeout: 120000,
  },
});
