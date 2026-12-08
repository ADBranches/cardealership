import assert from "node:assert/strict";
import { createListingUploadService } from "../features/admin-listing/services/listingUploadApi";
import type { SelectedListingImage } from "../features/admin-listing/types";

const image = (id: string, order: number): SelectedListingImage => ({
  id, order, imageType: order ? "general" : "primary",
  file: new File([new Uint8Array([1, 2, 3])], `${id}.jpg`, { type: "image/jpeg" }),
});
const images = [image("second", 1), image("first", 0)];
let form: FormData | undefined;
const request = async (path: string, token: string, options?: RequestInit): Promise<Response> => {
  assert.equal(path, "/api/cars/123/images/bulk");
  assert.equal(token, "synthetic-token");
  form = options?.body as FormData;
  return new Response(JSON.stringify({ files: [
    { clientFileId: "first", status: "uploaded", url: "https://example.invalid/one.webp" },
    { clientFileId: "second", status: "failed", error: { message: "Simulated storage failure" } },
  ] }), { status: 207, headers: { "Content-Type": "application/json" } });
};
const service = createListingUploadService({ request });
const result = await service.uploadImages("synthetic-token", "123", images);
assert.equal(result.success, false);
if (result.success) throw new Error("Expected partial upload failure");
assert.equal(result.code, "UPLOAD_FAILED");
assert.deepEqual(result.items.map(item => [item.imageId, item.success]), [["first", true], ["second", false]]);
assert.deepEqual(JSON.parse(String(form?.get("clientFileIds"))), ["first", "second"]);
assert.deepEqual(JSON.parse(String(form?.get("displayOrders"))), [0, 1]);
assert.equal(form?.getAll("images").length, 2);
const overLimit = await service.uploadImages("synthetic-token", "123", Array.from({ length: 11 }, (_, i) => image(String(i), i)));
assert.equal(overLimit.success, false);
if (!overLimit.success) assert.equal(overLimit.code, "VALIDATION_FAILED");
const noToken = await service.uploadImages("", "123", images);
assert.equal(noToken.success, false);
console.log("TSK031_BULK_ADAPTER=PASS");

const unknownResponse = createListingUploadService({ request: async () => new Response(JSON.stringify({files:[{clientFileId:"first",status:"uploaded",url:"https://example.invalid/one.webp"}]}),{status:207}) });
const unknown = await unknownResponse.uploadImages("synthetic-token","123",images);
assert.equal(unknown.success,false);
assert.deepEqual(unknown.items,[]);
const duplicateResponse = createListingUploadService({ request: async () => new Response(JSON.stringify({files:[{clientFileId:"first",status:"uploaded",url:"https://example.invalid/one.webp"},{clientFileId:"first",status:"failed"}]}),{status:207}) });
assert.deepEqual((await duplicateResponse.uploadImages("synthetic-token","123",images)).items,[]);
console.log("TSK031_AMBIGUOUS_UPLOAD_RESPONSE=PASS");
