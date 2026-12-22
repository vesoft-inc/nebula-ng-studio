import { defineConfig } from '@playwright/test';
const hosts = [
  { name: 'web', port: 4174, base: '/studio/' },
  { name: 'gui', port: 4175, base: '/' },
];
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: 3,
  use: {
    actionTimeout: 6500,
    viewport: { width: 1480, height: 980 },
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
  },
  projects: hosts.map(({ name, port }) => ({
    name,
    testMatch: '**/' + name + '/*.spec.ts',
    use: { baseURL: 'http://127.0.0.1:' + port },
  })),
  webServer: hosts.map(({ name, port, base }) => ({
    command: `pnpm --dir apps/${name} exec vite preview --host 127.0.0.1 --strictPort --port ${port} --base=${base}`,
    url: `http://127.0.0.1:${port}${base}`,
  })),
});
