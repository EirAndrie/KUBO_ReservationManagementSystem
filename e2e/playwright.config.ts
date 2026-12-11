import { defineConfig, devices } from "@playwright/test";
import { API_URL, BACKEND_DIR, FRONTEND_DIR, WEB_URL, backendEnv } from "./settings";

export default defineConfig({
  testDir: "./specs",
  globalSetup: "./global-setup.ts",
  // The specs share one database, so they run one at a time.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  // The Vite dev server compiles each lazy page on first visit.
  expect: { timeout: 10_000 },
  use: {
    baseURL: WEB_URL,
    // Resort dates are Asia/Manila (see frontend/src/lib/time.ts).
    timezoneId: "Asia/Manila",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // `npm test`, and so CI, runs only "chromium". `npm run test:cross` adds "phone"
  // and "firefox"; "webkit" runs only when asked for (see README).
  projects: [
    ...(
      [
        ["chromium", "Desktop Chrome"],
        ["firefox", "Desktop Firefox"],
        ["webkit", "Desktop Safari"],
      ] as const
    ).map(([name, device]) => ({
      name,
      testIgnore: /phone\.spec\.ts/,
      use: { ...devices[device], viewport: { width: 1440, height: 900 } },
    })),
    { name: "phone", testMatch: /phone\.spec\.ts/, use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      name: "api",
      // Rebuilds the throwaway database, then starts the API, which applies every migration.
      command: "node ../e2e/scripts/create-test-db.mjs && node -r ts-node/register src/server.ts",
      cwd: BACKEND_DIR,
      env: backendEnv,
      // The backend logs startup and migration errors to stdout.
      stdout: "pipe",
      url: `${API_URL}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      name: "web",
      command: `npx vite --port ${new URL(WEB_URL).port} --strictPort`,
      cwd: FRONTEND_DIR,
      env: { VITE_API_BASE_URL: API_URL },
      url: WEB_URL,
      timeout: 120_000,
      reuseExistingServer: false,
    },
  ],
});
