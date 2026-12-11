import { expect, test, type Page } from "@playwright/test";
import { SESSIONS } from "../settings";
import { createArrival, money } from "./data";
import { balanceDue } from "./helpers";

// Runs only in the "phone" project: below 900px the sidebar is off-canvas, and
// on phones list tables become cards.

/** How far the page can be scrolled sideways. Only the main area scrolls in the app. */
async function sidewaysScroll(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return page.getByRole("main").evaluate((main) => {
    const area = main.parentElement!;
    const root = document.documentElement;
    return Math.max(area.scrollWidth - area.clientWidth, root.scrollWidth - root.clientWidth);
  });
}

const PAGES = {
  staff: ["/staff", "/check-in-out", "/housekeeping", "/reservations", "/guests", "/payments", "/kubos"],
  admin: [
    "/admin",
    "/daily-report",
    "/reservations",
    "/kubos",
    "/kubo-types",
    "/employees",
    "/additional-charge-catalog",
    "/charge-requests",
    "/audit-logs",
  ],
} as const;

for (const role of ["staff", "admin"] as const) {
  test.describe(role, () => {
    test.use({ storageState: SESSIONS[role] });

    test("no page scrolls sideways", async ({ page }) => {
      test.slow();
      // So the lists have at least one row to lay out.
      const stay = await createArrival();
      for (const path of [...PAGES[role], `/reservations/${stay.reservationId}`]) {
        await page.goto(path);
        expect.soft(await sidewaysScroll(page), path).toBeLessThanOrEqual(0);
      }
      await stay.staff.dispose();
    });
  });
}

test.describe("front desk", () => {
  test.use({ storageState: SESSIONS.staff });

  test("the sidebar opens from the menu button and closes after navigating", async ({ page }) => {
    await page.goto("/staff");
    const guests = page.getByRole("link", { name: "Guests" });
    await expect(guests).not.toBeInViewport();

    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await guests.click();

    await expect(page).toHaveURL(/\/guests$/);
    await expect(guests).not.toBeInViewport();
  });

  test("Staff finds a booking, checks in, takes the balance and checks out", async ({ page }) => {
    test.slow();
    const stay = await createArrival();

    await page.goto(`/reservations?search=${encodeURIComponent(stay.fullName)}`);
    await page.getByRole("button", { name: new RegExp(stay.fullName) }).click();
    await expect(page.getByRole("heading", { name: stay.fullName })).toBeVisible();

    await page.getByRole("button", { name: "Check in" }).click();
    const drawer = page.getByRole("dialog", { name: new RegExp(stay.fullName) });
    for (const box of await drawer.getByRole("checkbox").all()) await box.check();
    await drawer.getByRole("button", { name: "Confirm check-in" }).click();
    await expect(page.getByText("Guest checked in. The kubo is now occupied.")).toBeVisible();

    const { outstanding_balance: due } = await stay.reservation();
    await page.getByRole("button", { name: `Collect ${money(due)}` }).click();
    const form = page.getByRole("dialog", { name: /Record payment/ });
    await form.getByRole("button", { name: "Record payment" }).click();
    await expect(form).toBeHidden();
    await expect(balanceDue(page)).toHaveText(money(0));

    await page.getByRole("button", { name: "Check out" }).click();
    await page
      .getByRole("dialog", { name: `Check out ${stay.fullName}?` })
      .getByRole("button", { name: "Check out" })
      .click();
    await expect(page.getByText("Guest checked out. The kubo is marked for cleaning.")).toBeVisible();
    expect((await stay.reservation()).status).toBe("CheckedOut");
    await stay.staff.dispose();
  });
});
