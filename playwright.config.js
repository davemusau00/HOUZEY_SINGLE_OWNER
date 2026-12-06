import { defineConfig, devices } from '@playwright/test';

const browserProjects = [
  { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'edge', use: { ...devices['Desktop Chrome'], channel: 'msedge' } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'webkit', use: { ...devices['Desktop Safari'] } },
];
const selectedProjects = (process.env.HOUZEY_E2E_BROWSERS ?? 'edge').split(',').map(name => name.trim()).filter(Boolean);
if (!selectedProjects.length) throw new Error('Select at least one HOUZEY_E2E_BROWSERS project.');
const unknownProjects = selectedProjects.filter(name => !browserProjects.some(project => project.name === name));
if (unknownProjects.length) throw new Error('Unknown HOUZEY_E2E_BROWSERS project: ' + unknownProjects.join(', '));

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  outputDir: 'test-results/experience-slice-01',
  globalSetup: './tests/e2e/global-setup.mjs',
  globalTeardown: './tests/e2e/global-teardown.mjs',
  use: {
    baseURL: 'http://127.0.0.1:18890',
    ...devices['Desktop Chrome'],
    channel: 'msedge',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: browserProjects.filter(project => selectedProjects.includes(project.name)),
});
