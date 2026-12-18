import { defineConfig } from '@playwright/test';

// Run against upstream #871 until the fork has a Graphs route.
export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/graphs',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
});
