import { authenticatedApiRequest } from "../../../api/client";
import type { TestDriveBookingPayload } from "../types";

export const TEST_DRIVE_BOOKING_ENDPOINT = "/api/bookings/create";
export const AVAILABLE_TEST_DRIVE_TIMES = [
  "09:00-10:00", "10:00-11:00", "11:00-12:00",
  "12:00-13:00", "13:00-14:00", "14:00-15:00",
  "15:00-16:00", "16:00-17:00", "17:00-18:00",
] as const;

export type TestDriveFailureCode = "SLOT_TAKEN" | "AUTH_REQUIRED" | "LIMIT_REACHED" | "VALIDATION_FAILED" | "REQUEST_FAILED";
export class TestDriveBookingError extends Error {
  constructor(public readonly code: TestDriveFailureCode, message: string) {
    super(message);
    this.name = "TestDriveBookingError";
  }
}

type BookingResponse = {
  success?: boolean;
  message?: string;
  booking?: { id?: number | string };
  errors?: string[];
};

export async function submitTestDriveBooking(
  payload: TestDriveBookingPayload,
  accessToken: string,
  request: typeof authenticatedApiRequest = authenticatedApiRequest,
): Promise<{ success: boolean; message: string }> {
  if (!accessToken.trim()) {
    throw new TestDriveBookingError("AUTH_REQUIRED", "Please sign in before booking a test drive.");
  }
  const carId = Number(payload.vehicleId);
  if (!Number.isSafeInteger(carId) || carId <= 0 || !AVAILABLE_TEST_DRIVE_TIMES.includes(payload.time as typeof AVAILABLE_TEST_DRIVE_TIMES[number])) {
    throw new TestDriveBookingError("VALIDATION_FAILED", "Select a valid vehicle and available time slot.");
  }
  const phone = payload.phone.trim();
  if (!phone) throw new TestDriveBookingError("VALIDATION_FAILED", "Enter a contact phone number.");
  const notes = [`Contact phone: ${phone}`, payload.notes?.trim()].filter(Boolean).join("\n");
  if (notes.length > 500) {
    throw new TestDriveBookingError("VALIDATION_FAILED", "Contact details and notes must be 500 characters or fewer.");
  }
  const response = await request(TEST_DRIVE_BOOKING_ENDPOINT, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ car_id: carId, booking_date: payload.date, time_slot: payload.time, notes }),
  });
  const body = await response.json().catch(() => null) as BookingResponse | null;
  if (response.status === 409) {
    throw new TestDriveBookingError("SLOT_TAKEN", "This slot was just taken. Please choose another available time.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new TestDriveBookingError("AUTH_REQUIRED", "Your session is no longer authorized. Please sign in again.");
  }
  if (response.status === 429) {
    throw new TestDriveBookingError("LIMIT_REACHED", body?.message ?? "Your active booking limit has been reached.");
  }
  if (response.status === 400 || response.status === 422) {
    throw new TestDriveBookingError("VALIDATION_FAILED", body?.errors?.join(" ") ?? body?.message ?? "Please review the booking details.");
  }
  if (response.status !== 201 || body?.success !== true || !body.booking?.id) {
    throw new TestDriveBookingError("REQUEST_FAILED", "Your booking could not be confirmed. Please retry without creating duplicate requests.");
  }
  return { success: true, message: body.message ?? "Your test-drive request was recorded." };
}
