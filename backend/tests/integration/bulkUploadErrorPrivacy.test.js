import test from "node:test";
import assert from "node:assert/strict";
import { createBulkCarImageUploadService } from "../../services/bulkCarImageUploadService.js";

const marker = "SYNTHETIC_PRIVATE_DATABASE_DETAIL";
const file = (id) => ({ clientFileId: id, originalname: `${id}.jpg`, mimetype: "image/jpeg", size: 100, buffer: Buffer.from(id) });
const stored = (id) => ({ publicId: `synthetic/${id}`, url: `https://example.invalid/${id}.webp` });

test("persistence exception returns a stable public error without private detail", async () => {
  const removed = [];
  const service = createBulkCarImageUploadService({
    carRepository: { findById: async () => ({ id: 7 }) },
    storage: { upload: async ({ file }) => stored(file.clientFileId), remove: async (id) => { removed.push(id); return true; } },
    imageRepository: { create: async ({ fileName, url }) => {
      if (fileName === "first.jpg") throw Object.assign(new Error(marker), { code: "23505" });
      return { id: 2, url };
    } },
  });
  const response = await service.uploadFiles({ carId: 7, files: [file("first"), file("second")] });
  assert.deepEqual(response.summary, { received: 2, uploaded: 1, rejected: 0, failed: 1 });
  assert.deepEqual(removed, ["synthetic/first"]);
  assert.equal(response.files[1].status, "uploaded");
  assert.deepEqual(response.files[0].error, { code: "PERSISTENCE_FAILED", message: "The image could not be saved. Please try again." });
  assert.equal(JSON.stringify(response).includes(marker), false);
});

test("unexpected provider exception does not expose private message or code", async () => {
  const service = createBulkCarImageUploadService({
    carRepository: { findById: async () => ({ id: 7 }) },
    storage: { upload: async () => { throw Object.assign(new Error(marker), { code: "SYNTHETIC_INTERNAL_PROVIDER_CODE" }); }, remove: async () => assert.fail("nothing was stored") },
    imageRepository: { create: async () => assert.fail("nothing to persist") },
  });
  const response = await service.uploadFiles({ carId: 7, files: [file("first")] });
  assert.deepEqual(response.files[0].error, { code: "STORAGE_FAILED", message: "The image could not be stored. Please try again." });
  assert.equal(JSON.stringify(response).includes(marker), false);
});
