import { expect, test, type Page } from "@playwright/test";
import { SESSIONS } from "../settings";
import { createArrival, createCatalogItem, money } from "./data";
import { balanceDue, chooseOption, tableRow } from "./helpers";

// BR-053 (overpayment approvals) and BR-057/BR-081 (charge reductions and
// reversals). The Administrator authorizes and corrects; Staff take the money.
// Neither stay is checked in, so no time-of-day fee applies.

async function expectBalance(page: Page, stay: Awaited<ReturnType<typeof createArrival>>, amount: number) {
  await page.goto(`/reservations/${stay.reservationId}`);
  await expect(balanceDue(page)).toHaveText(money(amount));
  expect(Number((await stay.reservation()).outstanding_balance)).toBe(amount);
}

test("Staff can overpay only with an Administrator's approval", async ({ browser }) => {
  test.slow();
  const stay = await createArrival(2000);
  const staff = await browser.newPage({ storageState: SESSIONS.staff });
  const admin = await browser.newPage({ storageState: SESSIONS.admin });
  const reason = `Bank transfer ${stay.referenceCode}`;

  async function openPayment(amount: string) {
    await staff.getByRole("button", { name: "Record payment" }).click();
    const form = staff.getByRole("dialog", { name: /Record payment/ });
    await form.getByLabel("Amount", { exact: true }).fill(amount);
    return form;
  }

  async function approve(max: string, why: string) {
    await admin.getByRole("button", { name: "Approve overpayment" }).click();
    const form = admin.getByRole("dialog", { name: "Approve an overpayment" });
    await form.getByLabel("Maximum amount over the balance").fill(max);
    await form.getByLabel("Reason").fill(why);
    await form.getByRole("button", { name: "Approve overpayment" }).click();
    await expect(form).toBeHidden();
    await expect(admin.getByRole("listitem").filter({ hasText: why })).toContainText("Available");
  }

  await test.step("without an approval the payment is refused", async () => {
    await expectBalance(staff, stay, 4000);
    const form = await openPayment("4100");
    await expect(form.getByText(/Ask an Administrator to approve an overpayment/)).toBeVisible();

    const response = staff.waitForResponse((r) => r.url().endsWith("/payments") && r.request().method() === "POST");
    await form.getByRole("button", { name: "Record payment" }).click();
    expect((await response).status()).toBe(400);
    await expect(staff.getByText((await (await response).json()).message)).toBeVisible();
    await expectBalance(staff, stay, 4000);
  });

  await test.step("an unused approval can be revoked", async () => {
    await admin.goto(`/reservations/${stay.reservationId}`);
    await approve("50", `Mistake ${stay.referenceCode}`);
    const row = admin.getByRole("listitem").filter({ hasText: "Mistake" });
    await row.getByRole("button", { name: "Revoke" }).click();
    await admin.getByRole("dialog").getByRole("button", { name: "Revoke approval" }).click();
    await expect(row).toContainText("Revoked");
  });

  await test.step("with an approval Staff record the overpayment", async () => {
    await approve("100", reason);
    await expectBalance(staff, stay, 4000);

    const form = await openPayment("4100");
    await chooseOption(staff, form.getByLabel(/Overpayment approval/), `Up to ₱100.00 · ${reason}`);
    await expect(staff.getByTitle(/· Mistake /)).toHaveCount(0); // The revoked one is not offered.
    await form.getByRole("button", { name: "Record payment" }).click();

    await expect(form).toBeHidden();
    await expectBalance(staff, stay, -100);
    await expect(staff.getByText("The guest has a credit of ₱100.00.")).toBeVisible();
    await expect(staff.getByRole("listitem").filter({ hasText: reason })).toContainText("Used");
  });

  await test.step("Staff refund the credit", async () => {
    await staff.getByRole("button", { name: "More reservation actions" }).click();
    await staff.getByRole("menuitem", { name: "Issue refund" }).click();
    const form = staff.getByRole("dialog", { name: "Issue refund" });
    await form.getByLabel("Refund amount").fill("100");
    await form.getByRole("button", { name: "Issue refund" }).click();

    await expect(form).toBeHidden();
    await expectBalance(staff, stay, 0);
  });

  await staff.close();
  await admin.close();
  await stay.staff.dispose();
});

test("Administrator reduces a charge and reverses part of the reduction", async ({ browser }) => {
  test.slow();
  const stay = await createArrival(2000);
  const item = await createCatalogItem(700);
  const applied = await stay.staff.post(`reservations/${stay.reservationId}/charges`, {
    data: { catalogId: item.catalogId, quantity: 1 },
  });
  expect(applied.status()).toBe(201);
  const admin = await browser.newPage({ storageState: SESSIONS.admin });

  async function correct(row: string, action: string, title: string, amount: string, submit: string) {
    await tableRow(admin, row).getByRole("button", { name: "Charge and payment actions" }).click();
    await admin.getByRole("menuitem", { name: action }).click();
    const drawer = admin.getByRole("dialog", { name: title });
    await drawer.getByLabel("Amount (PHP)").fill(amount);
    await drawer.getByLabel("Reason").fill("Boat left late");
    await drawer.getByRole("button", { name: submit }).click();
    await expect(drawer).toBeHidden();
  }

  await expectBalance(admin, stay, 4700);
  // The Administrator corrects; taking money stays with Staff (BR-005).
  await expect(admin.getByRole("button", { name: "Record payment" })).toHaveCount(0);

  await test.step("reduce the charge", async () => {
    await correct(item.name, "Reduce charge", "Reduce applied charge", "200", "Record reduction");
    await expect(admin.getByText("Charge reduction recorded.")).toBeVisible();
    await expectBalance(admin, stay, 4500);
    await expect(tableRow(admin, "Charge reduction")).toContainText("−₱200.00");
  });

  await test.step("reverse part of it", async () => {
    await correct("Charge reduction", "Reverse reduction", "Reverse charge reduction", "50", "Record reversal");
    await expect(admin.getByText("Charge reduction reversed.")).toBeVisible();
    await expectBalance(admin, stay, 4550);
    await expect(tableRow(admin, "Reduction reversal")).toContainText("₱50.00");
    expect(Number((await stay.reservation()).net_paid)).toBe(0);
  });

  await admin.close();
  await stay.staff.dispose();
});
