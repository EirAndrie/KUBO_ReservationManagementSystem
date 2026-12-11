import { execSync } from "node:child_process";
import { expect, test as setup } from "@playwright/test";
import { ACCOUNTS, BACKEND_DIR, SESSIONS, backendEnv } from "../settings";
import { signIn } from "./helpers";

setup("seed demo data", () => {
  setup.setTimeout(120_000);
  execSync("npm run db:seed", {
    cwd: BACKEND_DIR,
    env: { ...process.env, ...backendEnv },
    stdio: "inherit",
  });
});

for (const [role, home] of [
  ["admin", "/admin"],
  ["staff", "/staff"],
] as const) {
  setup(`save a ${role} session`, async ({ page }) => {
    await signIn(page, ACCOUNTS[role]);
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await page.context().storageState({ path: SESSIONS[role] });
  });
}
