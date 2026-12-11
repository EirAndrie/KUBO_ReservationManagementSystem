import { expect, type Page } from "@playwright/test";

/** Fills the sign-in form. The caller asserts what should happen next. */
export async function signIn(page: Page, account: { username: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(account.username);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

/** The figure under "Balance due" on a reservation page. Dialogs there have their own. */
export const balanceDue = (page: Page) =>
  page.getByRole("complementary").getByText("Balance due", { exact: true }).locator("+ *");

export const tableRow = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });
