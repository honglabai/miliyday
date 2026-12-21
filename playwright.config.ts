import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  webServer: process.env.MILI_E2E ? {
    command: 'node tests/serve.mjs', port: 4186, reuseExistingServer: false
  } : undefined,
  use: { baseURL: 'http://127.0.0.1:4186', headless: true, viewport: { width: 390, height: 844 } },
  projects: [
    { name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } },
  ],
});
