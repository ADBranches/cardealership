import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDisplayOrders, createBulkCarImageController } from '../controllers/bulkCarImageController.js';

test('bulk upload preserves original gallery positions across retries', async () => {
  assert.deepEqual(parseDisplayOrders({ body: {} }, 2), [0, 1]);
  assert.deepEqual(parseDisplayOrders({ body: { displayOrders: '[2,3]' } }, 2), [2, 3]);
  assert.throws(() => parseDisplayOrders({ body: { displayOrders: '[0,0]' } }, 2));
  assert.throws(() => parseDisplayOrders({ body: { displayOrders: '[0,10]' } }, 2));
  let received;
  const controller = createBulkCarImageController({
    async uploadFiles(value) {
      received = value;
      return { carId: value.carId, summary: { received: 1, uploaded: 1, failed: 0, rejected: 0 }, files: [] };
    },
  });
  const response = { code: 0, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await controller.uploadBulkImages({ params: { id: '27' }, body: { clientFileIds: '["retry-item"]', displayOrders: '[3]' }, files: [{ originalname: 'retry.webp' }] }, response);
  assert.equal(response.code, 201);
  assert.equal(received.files[0].displayOrder, 3);
  assert.equal(received.files[0].clientFileId, 'retry-item');
});
