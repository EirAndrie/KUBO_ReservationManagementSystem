import { expect, request, type APIRequestContext, type APIResponse } from "@playwright/test";
import { ACCOUNTS, API_URL } from "../settings";

/**
 * Test data made through the API, so a spec drives only the screens it is about.
 * Every call creates new records (own kubo, guest and reservation), so specs do
 * not depend on each other, on run order, or on the seeded kubos being free.
 */

/** Signs in through the API. Paths given to the context must not start with "/". */
export async function apiAs(role: keyof typeof ACCOUNTS): Promise<APIRequestContext> {
  const anonymous = await request.newContext({ baseURL: `${API_URL}/` });
  const { accessToken } = await body(await anonymous.post("auth/login", { data: ACCOUNTS[role] }));
  await anonymous.dispose();

  return request.newContext({
    baseURL: `${API_URL}/`,
    extraHTTPHeaders: { Authorization: `Bearer ${accessToken}` },
  });
}

/** The parsed body of a successful response; fails with the server's message otherwise. */
async function body(response: APIResponse) {
  expect(response.ok(), `${response.url()} ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

/** Random letters: guest names reject digits, and names, emails and IDs must not collide. */
export function letters(length = 8) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  return Array.from({ length }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

/** The calendar date at the resort as `YYYY-MM-DD`; `offsetDays` shifts it. */
function resortDate(offsetDays = 0) {
  const at = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(at);
}

/** Money as the app prints it (`formatMoney` in `frontend/src/lib/format.ts`). */
export function money(value: number | string) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

/** The API's answer to a sign-in attempt, without touching any browser session. */
export async function signInStatus(username: string, password: string) {
  const anonymous = await request.newContext({ baseURL: `${API_URL}/` });
  const response = await anonymous.post("auth/login", { data: { username, password } });
  await anonymous.dispose();
  return response.status();
}

/** A new price list item, so no other spec can rename, reprice or deactivate it. */
export async function createCatalogItem(unitPrice: number) {
  const admin = await apiAs("admin");
  const name = `E2E Item ${letters()}`;
  const { additionalChargeCatalog } = await body(
    await admin.post("additional-charge-catalog", {
      data: { chargeType: "RoomService", name, unitPrice },
    }),
  );
  await admin.dispose();
  return { name, catalogId: additionalChargeCatalog.catalog_id as string };
}

/** A new kubo with its own type, so no other spec can book or occupy it. */
export async function createKubo(admin: APIRequestContext, pricePerNight: number) {
  const tag = letters();
  const { kuboTypes } = await body(
    await admin.post("kubo-types", {
      data: { kuboTypeName: `E2E Type ${tag}`, kuboTypeCapacity: 4, pricePerNight },
    }),
  );
  const { kubos } = await body(
    await admin.post("kubos", {
      data: { kuboTypeId: kuboTypes.kubo_type_id, kuboNumber: `E2E-${tag}` },
    }),
  );
  return {
    kuboId: kubos.kubo_id as string,
    kuboNumber: kubos.kubo_number as string,
    typeName: kuboTypes.type_name as string,
  };
}

async function createGuest(staff: APIRequestContext) {
  const tag = letters();
  const lastName = `Guest ${tag}`;
  const { guests } = await body(
    await staff.post("guests", {
      data: {
        firstName: "Playwright",
        lastName,
        email: `e2e.${tag}@example.ph`,
        phone: `09${Math.floor(Math.random() * 1e9).toString().padStart(9, "0")}`,
        validIdType: "Passport",
        idNumber: `E2E-${tag}`,
      },
    }),
  );
  return { guestId: guests.guest_id as string, fullName: `Playwright ${lastName}` };
}

/**
 * A confirmed two-night stay starting today at the resort, ready to check in.
 * Two nights, so a run that crosses midnight can still check in the day after.
 * Checking in before 12:00 adds an early fee, so the balance depends on the time
 * of day: read it from the API instead of expecting a fixed amount.
 */
export async function createArrival(pricePerNight = 2000) {
  const admin = await apiAs("admin");
  const staff = await apiAs("staff");
  const kubo = await createKubo(admin, pricePerNight);
  const guest = await createGuest(staff);
  await admin.dispose();

  const { reservations } = await body(
    await staff.post("reservations", {
      data: {
        guestId: guest.guestId,
        bookingSource: "WalkIn",
        assignments: [{ kuboId: kubo.kuboId, checkInDate: resortDate(), checkOutDate: resortDate(2) }],
      },
    }),
  );
  const reservationId = reservations.reservation_id as string;
  await body(await staff.patch(`reservations/${reservationId}/confirm`));

  return {
    staff,
    reservationId,
    referenceCode: reservations.reference_code as string,
    ...kubo,
    ...guest,
    /** The reservation as the API reports it now. */
    reservation: async () => (await body(await staff.get(`reservations/${reservationId}`))).reservations,
  };
}
