import { defineConfig } from '@playwright/test';

const deployments = [
  { name: 'root', port: 4176, basePath: '' },
  { name: 'studio', port: 4177, basePath: '/studio' },
];

export default defineConfig({
  testDir: './server',
  outputDir: '../test-results/server',
  forbidOnly: !!process.env.CI,
  use: { trace: 'retain-on-failure' },
  projects: deployments.map(({ name, port, basePath }) => ({
    name,
    use: { baseURL: `http://127.0.0.1:${port}${basePath}/` },
  })),
  webServer: deployments.map(({ port, basePath }) => ({
    cwd: '../apps/server',
    command: './bin/studio -f ../../e2e/server/studio.yaml',
    env: { STUDIO_E2E_PORT: String(port), STUDIO_E2E_BASE_PATH: basePath },
    url: `http://127.0.0.1:${port}/api-studio/health`,
  })),
});
