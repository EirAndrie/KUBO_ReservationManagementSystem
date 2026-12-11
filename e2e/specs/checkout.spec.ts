import { expect, test, type Page } from "@playwright/test";
import { SESSIONS } from "../settings";
import { createArrival, money } from "./data";

// BR-051 to BR-054 (payments and refunds), BR-064 (zero balance at check-out).

test.use({ storageState: SESSIONS.staff });

const CHECK_OUT_LOCKED = "Check-out unlocks when the balance reaches ₱0.";

/** The figure under "Balance due" on the reservation page. */
// Scoped to the side column: the payment dialog has a "Balance due" of its own.
const balanceDue = (page: Page) =>
  page.getByRole("complementary").getByText("Balance due", { exact: true }).locator("+ *");

const ledgerRow = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

test("Staff checks a guest in, takes payments, refunds and checks out", async ({ page }) => {
  test.slow(); // One long front-desk flow across two pages.
  const stay = await createArrival();
  const checkOut = page.getByRole("button", { name: "Check out" });

  /** The page must show the API's balance, which must still be unsettled. */
  async function expectAmountDue() {
    const { outstanding_balance: due } = await stay.reservation();
    expect(Number(due)).toBeGreaterThan(0);
    await expect(balanceDue(page)).toHaveText(money(due));
    await expect(checkOut).toBeDisabled();
    await expect(page.getByText(CHECK_OUT_LOCKED)).toBeVisible();
    return { due: Number(due), collect: page.getByRole("button", { name: `Collect ${money(due)}` }) };
  }

  /** "Collect ₱X" opens the payment form already filled with the whole balance. */
  async function collectBalance() {
    const { collect } = await expectAmountDue();
    await collect.click();
    const form = page.getByRole("dialog", { name: /Record payment/ });
    await form.getByRole("button", { name: "Record payment" }).click();

    await expect(form).toBeHidden();
    await expect(balanceDue(page)).toHaveText(money(0));
    expect(Number((await stay.reservation()).outstanding_balance)).toBe(0);
    await expect(checkOut).toBeEnabled();
  }

  await test.step("check the guest in", async () => {
    await page.goto(`/reservations/${stay.reservationId}`);
    await page.getByRole("button", { name: "Check in" }).click();

    const drawer = page.getByRole("dialog", { name: new RegExp(stay.fullName) });
    await drawer.getByRole("checkbox", { name: /ID checked/ }).check();
    await drawer.getByRole("checkbox", { name: /Stay dates and kubo confirmed/ }).check();
    await drawer.getByRole("checkbox", { name: "Key handed over" }).check();
    await drawer.getByRole("button", { name: "Confirm check-in" }).click();

    await expect(page.getByText("Guest checked in. The kubo is now occupied.")).toBeVisible();
    await expectAmountDue();
  });

  await test.step("a pending payment does not change the balance", async () => {
    const before = await expectAmountDue();

    await page.getByRole("button", { name: "Record payment" }).click();
    const form = page.getByRole("dialog", { name: /Record payment/ });
    await form.getByLabel("Amount").fill("500");
    await form.getByRole("checkbox", { name: /Mark as completed now/ }).uncheck();
    await form.getByRole("button", { name: "Record payment" }).click();

    await expect(page.getByText("Payment recorded as pending.")).toBeVisible();
    await expect(ledgerRow(page, "Payment · Cash")).toContainText("Pending");
    expect((await expectAmountDue()).due).toBe(before.due);
  });

  await test.step("completing it lowers the balance, and check-out stays blocked", async () => {
    const before = await expectAmountDue();

    await page.goto("/payments");
    await page.getByRole("textbox", { name: "Search payments" }).fill(stay.referenceCode);
    const row = ledgerRow(page, stay.referenceCode);
    await row.getByRole("button", { name: "Payment actions" }).click();
    await page.getByRole("menuitem", { name: "Mark completed" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Mark completed" }).click();
    await expect(page.getByText("Payment marked completed.")).toBeVisible();
    await expect(row).toContainText("Completed");

    await page.goto(`/reservations/${stay.reservationId}`);
    expect((await expectAmountDue()).due).toBeLessThan(before.due);
    // The whole payment counted, not just part of it.
    expect(Number((await stay.reservation()).net_paid)).toBe(500);

    // The API refuses too, not only the disabled button.
    const refused = await stay.staff.patch(
      `reservations/${stay.reservationId}/kubos/${stay.kuboId}/check-out`,
    );
    expect(refused.status()).toBe(400);
    expect((await refused.json()).message).toContain("Outstanding balance must be zero");
  });

  await test.step("pay the rest", collectBalance);

  await test.step("a refund puts the amount back on the balance", async () => {
    await page.getByRole("button", { name: "More reservation actions" }).click();
    await page.getByRole("menuitem", { name: "Issue refund" }).click();
    const form = page.getByRole("dialog", { name: "Issue refund" });
    await form.getByLabel("Refund amount").fill("200");
    await form.getByRole("button", { name: "Issue refund" }).click();

    await expect(page.getByText("Refund issued.")).toBeVisible();
    await expect(ledgerRow(page, "Refund · Cash")).toContainText("₱200.00");
    // The balance was zero, so what is due now is exactly the refund.
    await expect(balanceDue(page)).toHaveText("₱200.00");
    await expectAmountDue();
  });

  await test.step("pay the refunded amount again", collectBalance);

  await test.step("check out", async () => {
    await checkOut.click();
    const confirm = page.getByRole("dialog", { name: `Check out ${stay.fullName}?` });
    await confirm.getByRole("button", { name: "Check out" }).click();

    await expect(page.getByText("Guest checked out. The kubo is marked for cleaning.")).toBeVisible();
    await expect(checkOut).toBeHidden();
    expect((await stay.reservation()).status).toBe("CheckedOut");
  });

  await stay.staff.dispose();
});
