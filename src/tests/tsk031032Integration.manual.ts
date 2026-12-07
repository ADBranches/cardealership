import assert from "node:assert/strict";
import { AVAILABLE_TEST_DRIVE_TIMES, submitTestDriveBooking, TestDriveBookingError } from "../features/test-drive/services/testDriveService";
import { loadBookingAvailability } from "../features/test-drive/services/availabilityApi";
import { normalizeSelectedImageOrder, validateImageSelection } from "../features/admin-listing/validation/imageSelectionValidation";

const today = new Date(2026, 11, 7);
const bookingDate = "2026-12-08";
let availabilityPath = "";
const availability = await loadBookingAvailability("17", bookingDate, {
  today, mockMode: false, fetcher: async (path) => {
    availabilityPath = String(path);
    return new Response(JSON.stringify({ success: true, carId: "17", date: bookingDate, bookedSlots: ["09:00-10:00"], availableSlots: AVAILABLE_TEST_DRIVE_TIMES.filter(slot => slot !== "09:00-10:00") }), { status: 200 });
  },
});
assert.equal(availabilityPath, "/api/bookings/available-slots/17/2026-12-08");
assert.equal(availability.success, true);
if (!availability.success) throw new Error(availability.message);
assert.ok(!availability.availableSlots.includes("09:00-10:00"));
assert.equal(availability.reservedSlots[0], "09:00-10:00");

let sent: {path: string; method?: string; body?: string} | undefined;
let thrown: unknown;
try {
  await submitTestDriveBooking(
    { vehicleId: "17", date: bookingDate, time: "10:00-11:00", phone: "+256700000000" },
    "synthetic-token",
    async (path, token, options) => {
      assert.equal(token, "synthetic-token");
      sent = { path, method: options?.method, body: options?.body?.toString() };
      return new Response(JSON.stringify({ success: false, message: "This time slot is already booked" }), { status: 409 });
    },
  );
} catch (error) { thrown = error; }
assert.ok(thrown instanceof TestDriveBookingError);
assert.equal(thrown.code, "SLOT_TAKEN");
assert.equal(sent?.path, "/api/bookings/create");
assert.equal(sent?.method, "POST");
const request = JSON.parse(sent?.body ?? "null");
assert.equal(request.car_id, 17);
assert.equal(request.booking_date, bookingDate);
assert.equal(request.time_slot, "10:00-11:00");
assert.ok(!Object.hasOwn(request, "user_id"));

const fakeFile = (name:string, type:string, size:number) => ({name,type,size,lastModified:1} as File);
const wrong = validateImageSelection([], [fakeFile("a.heic","image/heic",10)], { maximumFiles: 10 });
assert.equal(wrong.rejected[0]?.code,"INVALID_IMAGE_TYPE");
const tooMany = validateImageSelection([], Array.from({length:11},(_,i)=>fakeFile(`a${i}.jpg`,"image/jpeg",100)), {maximumFiles:10});
assert.equal(tooMany.accepted.length,10);
assert.equal(tooMany.rejected[0]?.code,"IMAGE_LIMIT_EXCEEDED");
const normalized = normalizeSelectedImageOrder([
  {id:"second",order:1,imageType:"primary",file:fakeFile("2.jpg","image/jpeg",10)},
  {id:"first",order:0,imageType:"primary",file:fakeFile("1.jpg","image/jpeg",10)},
]);
assert.deepEqual(normalized.map(image=>image.imageType),["primary","general"]);
console.log("TSK031032_TARGETED_CONTRACTS=PASS");
