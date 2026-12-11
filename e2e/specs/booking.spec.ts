import { expect, test } from "@playwright/test";
import { SESSIONS } from "../settings";

test.use({ storageState: SESSIONS.staff });

test("Staff registers a guest, books a kubo and confirms it", async ({ page }) => {
  // Unique per attempt, so a CI retry does not collide with the first guest.
  const unique = Date.now().toString().slice(-9);
  const email = `e2e.${unique}@example.ph`;
  const fullName = "Playwright Guest";
  test.slow(); // Three flows, each loading pages for the first time.

  await test.step("register the guest", async () => {
    await page.goto("/guests");
    await page.getByRole("button", { name: "Register guest" }).click();

    const form = page.getByRole("dialog", { name: /Register guest/ });
    await form.getByLabel("First Name").fill("Playwright");
    await form.getByLabel("Last Name").fill("Guest");
    await form.getByLabel("Email Address").fill(email);
    await form.getByLabel("Contact Phone Number").fill(`09${unique}`);
    await form.getByLabel("ID Number").fill(`E2E-${unique}`);
    await form.getByRole("button", { name: "Register guest" }).click();

    await expect(form).toBeHidden();
    await expect(page.getByText(email)).toBeVisible();
  });

  await test.step("book the first available kubo", async () => {
    // Leave the guest list, so the email below can only match the search result.
    await page.goto("/staff");
    await page.getByRole("button", { name: "New reservation" }).click();
    const wizard = page.getByRole("dialog", { name: /New reservation/ });
    const next = wizard.getByRole("button", { name: "Next" });

    await wizard.getByRole("combobox").fill(email);
    await page.getByText(email).click();
    await next.click();

    // The default dates (tomorrow, two nights) and source (walk-in) are kept.
    await next.click();

    await wizard.getByRole("checkbox").first().click();
    await next.click();

    await wizard.getByRole("button", { name: "Create reservation" }).click();
    await expect(wizard).toBeHidden();
    await expect(page.getByText(/created successfully for Playwright Guest/)).toBeVisible();
  });

  await test.step("confirm the booking", async () => {
    await page.goto(`/reservations?search=${encodeURIComponent(fullName)}`);
    await page.getByRole("cell", { name: fullName }).first().click();
    await expect(page.getByRole("heading", { name: fullName })).toBeVisible();

    await page.getByRole("button", { name: "Confirm" }).click();

    await expect(page.getByText(/confirmed successfully/)).toBeVisible();
    // "Check in" replaces "Confirm" once the status changes.
    await expect(page.getByRole("button", { name: "Check in" })).toBeVisible();
  });
});
