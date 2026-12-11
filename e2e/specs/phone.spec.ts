import { expect, test, type Page } from "@playwright/test";
import { SESSIONS } from "../settings";
import { apiAs, createArrival, createKubo, money } from "./data";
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

/** Gives the payments, charge request and housekeeping lists something to lay out too. */
async function createListData() {
  const stay = await createArrival();
  const admin = await apiAs("admin");
  const url = `reservations/${stay.reservationId}`;
  const unbooked = await createKubo(admin, 2000); // A booked kubo cannot go to Cleaning.
  const responses = [
    await stay.staff.post(`${url}/payments`, {
      data: { paymentAmount: 500, paymentType: "Deposit", paymentMethod: "Cash" },
    }),
    await stay.staff.post(`${url}/charge-requests`, {
      data: { description: `E2E sunset cruise ${stay.referenceCode}`, quantity: 1, proposedUnitAmount: 800 },
    }),
    await admin.patch(`kubos/${unbooked.kuboId}/status`, { data: { status: "Cleaning" } }),
  ];
  for (const response of responses) expect(response.ok(), await response.text()).toBe(true);
  await admin.dispose();
  return stay;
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
      const stay = await createListData();
      for (const path of [...PAGES[role], `/reservations/${stay.reservationId}`]) {
        await page.goto(path);
        expect.soft(await sidewaysScroll(page), path).toBeLessThanOrEqual(0);
        // A redirect would measure the wrong page.
        expect.soft(new URL(page.url()).pathname, path).toBe(path);
      }
      await stay.staff.dispose();
    });
  });
}

test.describe("front desk", () => {
  test.use({ storageState: SESSIONS.staff });

  test("the sidebar opens from the menu button and closes after navigating", async ({ page }) => {
    await page.goto("/staff");
    const menu = page.getByRole("button", { name: "Open navigation menu" });
    const guests = page.getByRole("link", { name: "Guests" });
    await expect(menu).toBeVisible(); // The shell has rendered.
    await expect(guests).not.toBeInViewport();

    await menu.click();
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
    await drawer.getByRole("checkbox", { name: /ID checked/ }).check();
    await drawer.getByRole("checkbox", { name: /Stay dates and kubo confirmed/ }).check();
    await drawer.getByRole("checkbox", { name: "Key handed over" }).check();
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
