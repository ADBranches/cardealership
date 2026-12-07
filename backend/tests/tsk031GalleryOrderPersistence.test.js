import test from 'node:test';
import assert from 'node:assert/strict';
import { createCarImageRepository } from '../repositories/bulkCarImageRepository.js';

test('retries persist explicit order rather than implicit insertion ID', async () => {
  const records = [];
  const repository = createCarImageRepository({
    async query(sql, values) {
      assert.match(sql, /display_order/);
      records.push(values);
      return { rows: [{ id: records.length, car_id: values[0], image_url: values[1], image_type: values[2], display_order: values[3] }] };
    }
  });
  const retry = await repository.create({carId: 7, url: 'https://example.invalid/second.webp', displayOrder: 1});
  const initial = await repository.create({carId: 7, url: 'https://example.invalid/first.webp', displayOrder: 0});
  assert.deepEqual(records.map(row => row[3]), [1, 0]);
  assert.deepEqual([retry.imageType, initial.imageType], ['general', 'primary']);
  assert.deepEqual([retry.displayOrder, initial.displayOrder], [1, 0]);
});
