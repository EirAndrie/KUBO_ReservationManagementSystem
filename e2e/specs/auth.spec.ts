import { expect, test } from "@playwright/test";
import { ACCOUNTS } from "../settings";
import { expectSignedOut, signIn } from "./helpers";

test("a signed-out visitor is sent to the sign-in page", async ({ page }) => {
  await page.goto("/reservations");
  await expectSignedOut(page);
});

test("a wrong password shows an error and stays signed out", async ({ page }) => {
  // An unknown username keeps the failed-login limiter away from the demo accounts.
  const response = page.waitForResponse((r) => r.url().endsWith("/auth/login"));
  await signIn(page, { username: "nobody", password: "Wrong@123" });

  const { message } = await (await response).json();
  await expect(page.getByText(message)).toBeVisible();
  await expectSignedOut(page);
});

test("signing out ends the session", async ({ page }) => {
  // Signs in here: signing out revokes the token, which would break a saved session.
  await signIn(page, ACCOUNTS.staff);
  await expect(page).toHaveURL(/\/staff$/);

  const logout = page.waitForResponse((r) => r.url().endsWith("/auth/logout"));
  await page.getByRole("button", { name: "Sign out" }).click();

  expect((await logout).ok()).toBe(true);
  await expectSignedOut(page);
  await page.goto("/staff");
  await expectSignedOut(page);
});
