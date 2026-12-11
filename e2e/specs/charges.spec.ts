import { expect, test, type Page } from "@playwright/test";
import { SESSIONS } from "../settings";
import { createArrival, createCatalogItem, money } from "./data";
import { balanceDue, tableRow } from "./helpers";

// BR-042 to BR-044 and BR-047: catalog charges bill at once, custom charges only
// after an Administrator approves them.

test("a custom charge is billed only once an Administrator approves it", async ({ browser }) => {
  test.slow(); // Two signed-in people taking turns.
  // Two nights at ₱2,000 and never checked in, so no time-of-day fee can apply.
  const stay = await createArrival(2000);
  const item = await createCatalogItem(350);
  const staff = await browser.newPage({ storageState: SESSIONS.staff });
  const admin = await browser.newPage({ storageState: SESSIONS.admin });

  const request = (what: string) => `E2E ${what} ${stay.referenceCode}`;
  const [approved, rejected, adjusted, withdrawn] = ["bonfire", "karaoke", "boat ride", "grill"].map(request);
  const pending = staff.getByRole("listitem");

  /** The reservation page, freshly loaded, must show this balance from the API. */
  async function expectBalance(amount: number) {
    await staff.goto(`/reservations/${stay.reservationId}`);
    await expect(balanceDue(staff)).toHaveText(money(amount));
    expect(Number((await stay.reservation()).outstanding_balance)).toBe(amount);
  }

  async function openChargeForm(page: Page) {
    await page.getByRole("button", { name: "Add charge" }).click();
    return page.getByRole("dialog", { name: "Add charge" });
  }

  async function requestCharge(description: string, unitPrice: string) {
    const form = await openChargeForm(staff);
    await form.getByText("Custom charge", { exact: true }).click();
    await form.getByLabel("Description").fill(description);
    await form.getByLabel("Unit price").fill(unitPrice);
    await form.getByRole("button", { name: "Send for approval" }).click();

    await expect(form).toBeHidden();
    await expect(pending.filter({ hasText: description })).toBeVisible();
  }

  await test.step("Staff adds a price list charge, billed right away", async () => {
    await expectBalance(4000);

    const form = await openChargeForm(staff);
    await form.getByLabel("Item").fill(item.name);
    await staff.getByTitle(`${item.name} · ₱350.00`).click();
    await form.getByLabel("Quantity").fill("2");
    await form.getByRole("button", { name: "Add charge" }).click();

    await expect(staff.getByText("Charge added.")).toBeVisible();
    await expect(tableRow(staff, item.name)).toContainText("₱700.00");
    await expectBalance(4700);
  });

  await test.step("Staff requests custom charges, which are not billed yet", async () => {
    await requestCharge(approved, "300");
    await requestCharge(rejected, "250");
    await requestCharge(adjusted, "500");
    await requestCharge(withdrawn, "150");
    await expectBalance(4700);
  });

  await test.step("Staff withdraws one", async () => {
    await pending.filter({ hasText: withdrawn }).getByRole("button", { name: "Withdraw" }).click();
    await expect(pending.filter({ hasText: withdrawn })).toBeHidden();
    await expectBalance(4700);
  });

  await test.step("Administrator rejects one: nothing is billed", async () => {
    await admin.goto("/charge-requests");
    await tableRow(admin, rejected).getByRole("button", { name: "Reject" }).click();
    const form = admin.getByRole("dialog", { name: "Reject charge request?" });
    const submit = form.getByRole("button", { name: "Reject request" });
    await expect(submit).toBeDisabled(); // A reason is required.
    await form.getByLabel("Reason").fill("Not offered this season");
    await submit.click();

    await expect(admin.getByText("Charge request rejected.")).toBeVisible();
    await expect(tableRow(admin, rejected)).toBeHidden();
    await expectBalance(4700);
    // The ledger loads after the balance, so wait for it before looking for a missing row.
    await expect(tableRow(staff, item.name)).toBeVisible();
    await expect(tableRow(staff, rejected)).toBeHidden();
  });

  await test.step("Administrator approves one at the proposed price", async () => {
    await tableRow(admin, approved).getByRole("button", { name: "Review" }).click();
    const form = admin.getByRole("dialog", { name: "Review charge request" });
    await form.getByRole("button", { name: "Approve and bill" }).click();

    await expect(form).toBeHidden();
    await expectBalance(5000);
    await expect(tableRow(staff, approved)).toContainText("₱300.00");
  });

  await test.step("Administrator adjusts the price of one, with a reason", async () => {
    await tableRow(admin, adjusted).getByRole("button", { name: "Review" }).click();
    const form = admin.getByRole("dialog", { name: "Review charge request" });
    const submit = form.getByRole("button", { name: "Approve and bill" });
    await form.getByLabel(/Unit price/).fill("450");
    await expect(submit).toBeDisabled(); // A changed price needs a reason.
    await form.getByLabel("Reason").fill("Shared boat rate");
    await submit.click();

    await expect(form).toBeHidden();
    await expectBalance(5450);
    await expect(tableRow(staff, adjusted)).toContainText("₱450.00");
    // Asked of the API: the page shows no pending list while it is still loading.
    const response = await stay.staff.get(`additional-charge-requests?reservationId=${stay.reservationId}`);
    const { additionalChargeRequests: requests } = await response.json();
    expect(requests.map((r: { status: string }) => r.status).sort()).toEqual([
      "Approved",
      "Approved",
      "Rejected",
      "Withdrawn",
    ]);
  });

  await staff.close();
  await admin.close();
  await stay.staff.dispose();
});
