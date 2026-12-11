import { expect, test } from "@playwright/test";
import { SESSIONS } from "../settings";
import { apiAs, createArrival, letters, signInStatus } from "./data";
import { chooseOption, signIn, tableRow } from "./helpers";

// Administrator configuration: BR-006/BR-007 (employees), BR-016 to BR-023
// (kubo types and kubos) and BR-042 (price list).

test.use({ storageState: SESSIONS.admin });

// The passwords below follow the API's rule (8 to 12 with upper, lower, digit and
// symbol), which is stricter than the form's "6-12" hint and BR-003.
test("Administrator manages an employee account", async ({ page, browser }) => {
  test.slow();
  const tag = letters();

  async function addEmployee(username: string, lastName: string) {
    await page.getByRole("button", { name: "Add employee" }).click();
    const form = page.getByRole("dialog", { name: /Register New Employee Account/ });
    await form.getByLabel("First Name").fill("Playwright");
    await form.getByLabel("Last Name").fill(lastName);
    await form.getByLabel("Username").fill(username);
    await form.getByLabel(/^Password/).fill("First@123");
    await chooseOption(page, form.getByLabel("Assigned Operational Role"), /^Staff - /);
    await form.getByRole("button", { name: "Add employee" }).click();

    await expect(form).toBeHidden();
    await expect(tableRow(page, `@${username}`)).toContainText("Active");
    return `Playwright ${lastName}`;
  }

  async function openAction(fullName: string, action: string) {
    await page.getByRole("button", { name: `Actions for ${fullName}` }).click();
    await page.getByRole("menuitem", { name: action }).click();
  }

  const username = `e2e.${tag}`;
  await page.goto("/employees");
  const fullName = await addEmployee(username, `Clerk ${tag}`);

  await test.step("the new Staff account can sign in", async () => {
    const theirs = await browser.newPage({ storageState: { cookies: [], origins: [] } });
    await signIn(theirs, { username, password: "First@123" });
    await expect(theirs).toHaveURL(/\/staff$/);
    await theirs.close();
  });

  await test.step("a password reset replaces the old password", async () => {
    await openAction(fullName, "Reset password");
    const form = page.getByRole("dialog", { name: /Reset Staff Password/ });
    await form.getByLabel("New Password").fill("Second@12");
    await form.getByRole("button", { name: "Reset password" }).click();

    await expect(page.getByText("Password reset.")).toBeVisible();
    expect(await signInStatus(username, "First@123")).toBe(401);
    expect(await signInStatus(username, "Second@12")).toBe(200);
  });

  await test.step("suspending blocks sign-in until access is restored", async () => {
    await openAction(fullName, "Suspend access");
    await page.getByRole("dialog").getByRole("button", { name: /Suspend access/ }).click();
    await expect(tableRow(page, `@${username}`)).toContainText("Suspended");
    expect(await signInStatus(username, "Second@12")).toBe(403);

    await openAction(fullName, "Restore access");
    await page.getByRole("dialog").getByRole("button", { name: /Restore access/ }).click();
    await expect(tableRow(page, `@${username}`)).toContainText("Active");
    expect(await signInStatus(username, "Second@12")).toBe(200);
  });

  await test.step("an account with no recorded work can be deleted", async () => {
    const unused = `e2e.unused.${tag}`;
    const unusedName = await addEmployee(unused, `Temp ${tag}`);
    await openAction(unusedName, "Delete account");
    await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();

    await expect(page.getByText("Employee deleted.")).toBeVisible();
    await expect(tableRow(page, `@${unused}`)).toBeHidden();
  });
});

test("Administrator manages kubo types and kubos", async ({ page }) => {
  test.slow();
  const tag = letters();
  // Booked at ₱2,000 a night for two nights, before the rate is changed.
  const stay = await createArrival(2000);
  const typeName = `E2E Villa ${tag}`;
  const kuboNumber = `E2E-V-${tag}`;
  const admin = await apiAs("admin");

  async function kuboByNumber(number: string) {
    const response = await admin.get("kubos?limit=100");
    const { kubos } = await response.json();
    return kubos.find((k: { kubo_number: string }) => k.kubo_number === number);
  }

  async function changeRate(type: string, rate: string) {
    await page.getByRole("button", { name: `Actions for ${type}` }).click();
    await page.getByRole("menuitem", { name: "Edit type & rate" }).click();
    const drawer = page.getByRole("dialog", { name: /Edit kubo type/ });
    await drawer.getByLabel("Nightly rate").fill(rate);
    await drawer.getByRole("button", { name: "Save changes" }).click();
    await expect(drawer).toBeHidden();
  }

  await test.step("create a kubo type", async () => {
    await page.goto("/kubo-types");
    await page.getByRole("button", { name: "New type" }).click();
    const drawer = page.getByRole("dialog", { name: /New kubo type/ });
    await drawer.getByLabel("Name").fill(typeName);
    await drawer.getByLabel("Max guests").fill("5");
    await drawer.getByLabel("Nightly rate").fill("3000");
    await drawer.getByRole("button", { name: "Create type" }).click();

    await expect(page.getByText(`Kubo type "${typeName}" created successfully.`)).toBeVisible();
    await expect(tableRow(page, typeName)).toContainText("₱3,000");
  });

  await test.step("a new rate leaves an existing booking at its booked rate", async () => {
    await changeRate(stay.typeName, "2600");
    await expect(tableRow(page, stay.typeName)).toContainText("₱2,600");
    expect(Number((await stay.reservation()).accommodation_total)).toBe(4000);
  });

  await test.step("add a kubo of the new type", async () => {
    await page.goto("/kubos");
    await page.getByRole("button", { name: "Add kubo" }).click();
    const form = page.getByRole("dialog", { name: /Register New Kubo Unit/ });
    await form.getByLabel("Cottage Identifier / Room Number").fill(kuboNumber);
    await chooseOption(page, form.getByLabel("Cottage Category & Base Rate"), new RegExp(`^${typeName} \\(`));
    await form.getByRole("button", { name: "Add kubo" }).click();

    await expect(page.getByText("Kubo added.")).toBeVisible();
    expect((await kuboByNumber(kuboNumber)).type_name).toBe(typeName);
  });

  await test.step("take it out for maintenance", async () => {
    await page.goto(`/kubos?view=list&search=${kuboNumber}`);
    await page.getByRole("button", { name: `Actions for ${kuboNumber}` }).click();
    await page.getByRole("menuitem", { name: "Change status" }).click();
    const form = page.getByRole("dialog", { name: /Update Cottage Status/ });
    await chooseOption(page, form.getByRole("combobox"), "Maintenance");
    await form.getByRole("button", { name: "Change status" }).click();

    await expect(page.getByText("Kubo status updated.")).toBeVisible();
    await expect(tableRow(page, kuboNumber)).toContainText("Maintenance");
  });

  await test.step("a type with kubos cannot be deleted, an unused kubo and type can", async () => {
    await page.goto("/kubo-types");
    await page.getByRole("button", { name: `Actions for ${typeName}` }).click();
    await expect(page.getByRole("menuitem", { name: "Delete type" })).toBeDisabled();

    await page.goto(`/kubos?view=list&search=${kuboNumber}`);
    await page.getByRole("button", { name: `Actions for ${kuboNumber}` }).click();
    await page.getByRole("menuitem", { name: "Delete kubo" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete kubo" }).click();
    await expect(page.getByText("Kubo deleted.")).toBeVisible();

    await page.goto("/kubo-types");
    await page.getByRole("button", { name: `Actions for ${typeName}` }).click();
    await page.getByRole("menuitem", { name: "Delete type" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete type" }).click();
    await expect(page.getByText("Kubo type deleted successfully.")).toBeVisible();
    await expect(tableRow(page, typeName)).toBeHidden();
  });

  await admin.dispose();
  await stay.staff.dispose();
});

test("Administrator manages a price list item that Staff can then use", async ({ page, browser }) => {
  test.slow();
  const name = `E2E Kayak ${letters()}`;
  const stay = await createArrival();
  const staff = await browser.newPage({ storageState: SESSIONS.staff });

  /** Whether Staff are offered the item when adding a charge. */
  async function expectOfferedToStaff(label: string | null) {
    await staff.goto(`/reservations/${stay.reservationId}`);
    await staff.getByRole("button", { name: "Add charge" }).click();
    const form = staff.getByRole("dialog", { name: "Add charge" });
    // A seeded item first, so the list has loaded before anything is judged missing.
    await form.getByLabel("Item").fill("Breakfast");
    await expect(staff.getByTitle(/^Breakfast · /)).toBeVisible();
    await form.getByLabel("Item").fill(name);
    const option = staff.getByTitle(new RegExp(`^${name} · `));
    if (label) await expect(option).toHaveAttribute("title", `${name} · ${label}`);
    else await expect(option).toHaveCount(0);
  }

  async function openAction(action: string) {
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: action }).click();
  }

  await test.step("add an item", async () => {
    await page.goto("/additional-charge-catalog");
    await page.getByRole("button", { name: "Add item" }).click();
    const drawer = page.getByRole("dialog", { name: /Add item/ });
    await drawer.getByLabel("Item name").fill(name);
    await drawer.getByLabel("Default unit price").fill("600");
    await drawer.getByRole("button", { name: "Add item" }).click();

    await expect(page.getByText(`“${name}” added to the charge catalog.`)).toBeVisible();
    await expect(tableRow(page, name)).toContainText("₱600.00");
    await expectOfferedToStaff("₱600.00");
  });

  await test.step("an unusually high price needs confirmation", async () => {
    await openAction("Edit item");
    const drawer = page.getByRole("dialog", { name: /Edit item/ });
    await drawer.getByLabel("Default unit price").fill("15000");
    await drawer.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("button", { name: "Review price" }).click();
    await expect(drawer).toBeVisible();
    const admin = await apiAs("admin");
    const { additionalChargeCatalog: items } = await (await admin.get("additional-charge-catalog?limit=100")).json();
    expect(Number(items.find((i: { name: string }) => i.name === name).unit_price)).toBe(600);
    await admin.dispose();

    await drawer.getByLabel("Default unit price").fill("650");
    await drawer.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText(`“${name}” updated.`)).toBeVisible();
    await expect(tableRow(page, name)).toContainText("₱650.00");
  });

  await test.step("a deactivated item is no longer offered", async () => {
    await openAction("Deactivate item");
    await page.getByRole("dialog").getByRole("button", { name: "Deactivate item" }).click();
    await expect(tableRow(page, name)).toContainText("Inactive");
    await expectOfferedToStaff(null);
  });

  await test.step("delete the unused item", async () => {
    await openAction("Delete item");
    await page.getByRole("dialog").getByRole("button", { name: "Delete item" }).click();
    await expect(page.getByText("Catalog item deleted.")).toBeVisible();
    await expect(tableRow(page, name)).toBeHidden();
  });

  await staff.close();
  await stay.staff.dispose();
});
