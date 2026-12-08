import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookingWithDatabase } from '../../controllers/bookingController.js';

const conflict = { success: false, message: 'This time slot is already booked' };
function request() {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() + 4);
  if (day.getUTCDay() === 0) day.setUTCDate(day.getUTCDate() + 1);
  return { user: { id: 11 }, body: { car_id: 7, booking_date: day.toISOString().slice(0, 10), time_slot: '09:00-10:00' } };
}
function response() {
  return { code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
test('occupied slot never exposes other customer or booking identifiers', async () => {
  const results = [
    { rowCount: 1, rows: [{ id: 11 }] },
    { rowCount: 1, rows: [{ count: '0' }] },
    { rowCount: 1, rows: [{ id: 7 }] },
    { rowCount: 1, rows: [{ id: 987, user_id: 432, status: 'pending' }] },
  ];
  let calls = 0;
  const database = { withTransaction: work => work({ query: async () => {
    assert.ok(calls < results.length, 'conflict must not reach insert');
    return results[calls++];
  } }) };
  const res = response();
  await createBookingWithDatabase(request(), res, database);
  assert.equal(calls, 4);
  assert.equal(res.code, 409);
  assert.deepEqual(res.body, conflict);
});
test('database unique violation uses the same private conflict response', async () => {
  const database = { withTransaction: async () => { throw Object.assign(new Error('synthetic conflict'), { code: '23505', detail: 'synthetic private data' }); } };
  const res = response();
  await createBookingWithDatabase(request(), res, database);
  assert.equal(res.code, 409);
  assert.deepEqual(res.body, conflict);
});
