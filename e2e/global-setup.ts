import { execSync } from "node:child_process";
import { chromium, expect } from "@playwright/test";
import { ACCOUNTS, BACKEND_DIR, SESSIONS, WEB_URL, backendEnv } from "./settings";
import { signIn } from "./specs/helpers";

/**
 * Seeds the demo accounts and inventory, then saves one signed-in session per
 * role. The database is recreated whenever the servers start, so this is a
 * global setup rather than a setup project: UI mode skips setup projects by
 * default and would be left with an empty database.
 */
export default async function globalSetup() {
  execSync("npm run db:seed", {
    cwd: BACKEND_DIR,
    env: { ...process.env, ...backendEnv },
    stdio: "inherit",
  });

  const browser = await chromium.launch();
  try {
    for (const [role, home] of [
      ["admin", "/admin"],
      ["staff", "/staff"],
    ] as const) {
      const page = await browser.newPage({ baseURL: WEB_URL });
      await signIn(page, ACCOUNTS[role]);
      // Generous: the Vite dev server compiles the app on this first visit.
      await expect(page).toHaveURL(new RegExp(`${home}$`), { timeout: 60_000 });
      await page.context().storageState({ path: SESSIONS[role] });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
