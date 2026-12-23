import { defineConfig, devices } from '@playwright/test';

// Set BASE_URL to run the same suite against another build or the live site.
const externalUrl = process.env.BASE_URL;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: externalUrl || 'http://localhost:4321',
  },
  webServer: externalUrl
    ? undefined
    : {
        command: 'npm run preview',
        url: 'http://localhost:4321',
        reuseExistingServer: !process.env.CI,
      },
});
