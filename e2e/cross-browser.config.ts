import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  // Heap and hash table interactions timed out with four concurrent workers.
  workers: 1,
  grep: /(?:^|\s)@cross-browser(?:\s|$)/,
  projects: [
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
