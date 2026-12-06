import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const e2eDataDir = path.join(os.tmpdir(), 'khata-e2e-data');
fs.mkdirSync(e2eDataDir, { recursive: true });
const e2eDbPath = path.join(e2eDataDir, 'e2e.db');

const preinstalledShell =
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
const executablePath = fs.existsSync(preinstalledShell) ? preinstalledShell : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'on-first-retry',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
    },
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
  webServer: {
    command: 'npx tsx server.ts',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      ...process.env,
      PORT: '3100',
      NODE_ENV: 'development',
      DATA_DIR: e2eDataDir,
      KHATA_DB_PATH: e2eDbPath,
    },
  },
});
