import { expect, test } from "@playwright/test";
import { SESSIONS } from "../settings";

// BR-005: the Administrator and Staff roles are disjoint.

test.describe("Staff", () => {
  test.use({ storageState: SESSIONS.staff });

  test("sees front-desk navigation and can start a booking", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/staff$/);

    const nav = page.getByRole("complementary", { name: "Main navigation" });
    await expect(nav.getByRole("link", { name: "Guests" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Employees" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "New reservation" })).toBeVisible();
  });

  test("cannot open an Administrator page", async ({ page }) => {
    await page.goto("/employees");
    await expect(page).toHaveURL(/\/staff$/);
  });
});

test.describe("Administrator", () => {
  test.use({ storageState: SESSIONS.admin });

  test("sees admin navigation and no booking button", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/admin$/);

    const nav = page.getByRole("complementary", { name: "Main navigation" });
    await expect(nav.getByRole("link", { name: "Employees" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Guests" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "New reservation" })).toHaveCount(0);
  });

  test("cannot open a Staff page", async ({ page }) => {
    await page.goto("/check-in-out");
    await expect(page).toHaveURL(/\/admin$/);
  });
});
