import { expect, type Locator, type Page } from "@playwright/test";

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

/**
 * Chooses from a drop-down with no search box. Long lists are only partly drawn,
 * so it steps down with the keyboard until the option exists.
 */
export async function chooseOption(page: Page, combobox: Locator, title: string | RegExp) {
  await combobox.click();
  const option = page.getByTitle(title);
  // Wait for the list to load, or the key presses are spent on an empty one.
  await expect(page.getByRole("option").first()).toBeAttached();
  for (let step = 0; step < 100 && !(await option.isVisible()); step++) {
    await combobox.press("ArrowDown");
  }
  await option.click();
}
