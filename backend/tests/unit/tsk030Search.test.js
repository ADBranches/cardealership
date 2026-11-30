import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCars } from '../../models/carsModel.js';
import { createAnalyticsRepository } from '../../repositories/analyticsRepository.js';

test('TSK-030 hydrates a paginated result while preserving search order and vehicle response shape', async () => {
  const calls = [];
  const repository = { async searchInventory(filters) {
    calls.push(filters);
    return { data: [{ id: 9 }, { id: 3 }], total: 17, limit: 2, offset: 2 };
  } };
  const database = { async query(sql, values) {
    assert.match(sql, /WHERE c.id = ANY\(\$1::integer\[\]\)/);
    assert.deepEqual(values, [[9, 3]]);
    return { rows: [
      { id: 3, price: '22000.50', make: 'Honda', images: [{ id: 2, url: '/b.jpg', type: 'general' }] },
      { id: 9, price: '12000.25', make: 'Toyota', images: [{ id: 1, url: '/a.jpg', type: 'primary' }] },
    ] };
  } };
  const result = await searchCars({ limit: '2', offset: '2' }, { repository, database });
  assert.deepEqual(calls[0], { limit: '2', offset: '2', sortBy: 'createdAt', sortOrder: 'desc' });
  assert.deepEqual(result.cars.map(c => c.id), [9, 3]);
  assert.deepEqual(result.cars.map(c => c.price), [12000.25, 22000.50]);
  assert.ok(result.cars.every(c => Array.isArray(c.images)));
  assert.equal(result.total, 17);
});

test('TSK-030 returns count metadata for a page beyond the last result', async () => {
  const repository = { async searchInventory() { return { data: [], total: 4, limit: 10, offset: 20 }; } };
  const database = { async query() { throw new Error('Should not query cars for empty page'); } };
  assert.deepEqual(await searchCars({ offset: '20' }, { repository, database }),
    { cars: [], total: 4, limit: 10, offset: 20 });
});

test('TSK-030 delegates safe sorting and query validation to canonical search repository', async () => {
  const captured = [];
  const database = { async query(sql, values) {
    captured.push({ sql, values });
    return { rows: [{ total: '0', data: [] }] };
  } };
  const repo = createAnalyticsRepository(database);
  assert.deepEqual(await repo.searchInventory({ make: 'Toyota', sortBy: 'price', sortOrder: 'asc', limit: '10' }),
    { data: [], total: 0, limit: 10, offset: 0 });
  assert.equal(captured.length, 1);
  assert.ok(captured[0].sql.includes('strpos(lower('));
  assert.equal(captured[0].values[0], 'Toyota');
  await assert.rejects(repo.searchInventory({ sortBy: 'price; DROP TABLE cars' }), { code: 'INVALID_QUERY' });
  await assert.rejects(repo.searchInventory({ minMileage: '500', maxMileage: '100' }), { code: 'INVALID_QUERY' });
  await assert.rejects(repo.searchInventory({ limit: '101' }), { code: 'INVALID_QUERY' });
  assert.equal(captured.length, 1, 'Invalid queries must fail before touching PostgreSQL');
});
