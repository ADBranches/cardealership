import { authenticatedApiRequest } from "../../../api/client";
import type { ListingUploadItemResult, ListingUploadResult, ListingUploadService, SelectedListingImage } from "../types";

type BulkFile = { clientFileId?: string; status?: string; url?: string | null; error?: { code?: string; message?: string } | null };
type BulkResponse = { files?: BulkFile[]; error?: { code?: string; message?: string }; summary?: { received?: number; uploaded?: number } };

class LiveListingUploadService implements ListingUploadService {
  private uploadInFlight = false;
  constructor(private readonly request: typeof authenticatedApiRequest = authenticatedApiRequest) {}

  async uploadImages(accessToken: string, listingId: string, images: SelectedListingImage[]): Promise<ListingUploadResult> {
    if (this.uploadInFlight) return { success: false, code: "UPLOAD_FAILED", message: "An image upload is already in progress.", items: [] };
    if (!accessToken.trim()) return { success: false, code: "UNAUTHORIZED", message: "Authentication is required.", items: [] };
    if (!/^\d+$/.test(listingId) || Number(listingId) <= 0) return { success: false, code: "VALIDATION_FAILED", message: "A valid vehicle ID is required.", items: [] };
    if (images.length === 0) return { success: true, items: [], mock: false };
    if (images.length > 10) return { success: false, code: "VALIDATION_FAILED", message: "Choose no more than ten images per upload.", items: [] };

    const sorted = [...images].sort((a, b) => a.order - b.order);
    if (sorted.some((image) => !["image/jpeg", "image/png", "image/webp"].includes(image.file.type) || image.file.size > 5 * 1024 * 1024)) {
      return { success: false, code: "VALIDATION_FAILED", message: "Use JPEG, PNG or WebP images of at most 5 MB each.", items: [] };
    }

    this.uploadInFlight = true;
    try {
      const form = new FormData();
      sorted.forEach((image) => form.append("images", image.file));
      form.append("clientFileIds", JSON.stringify(sorted.map((image) => image.id)));
      form.append("displayOrders", JSON.stringify(sorted.map((image) => image.order)));
      const response = await this.request(`/api/cars/${encodeURIComponent(listingId)}/images/bulk`, accessToken, { method: "POST", body: form });
      const payload = await response.json().catch(() => null) as BulkResponse | null;
      if (response.status === 401 || response.status === 403) {
        return { success: false, code: "UNAUTHORIZED", message: "Your session cannot upload vehicle images.", items: [] };
      }
      if (response.status === 413 || response.status === 400) {
        return { success: false, code: "VALIDATION_FAILED", message: payload?.error?.message ?? "The selected files were rejected by the server.", items: [] };
      }
      if (![201, 207, 422].includes(response.status) || !Array.isArray(payload?.files)) {
        return { success: false, code: "UPLOAD_FAILED", message: payload?.error?.message ?? `Upload failed (HTTP ${response.status}).`, items: [] };
      }
      const byId = new Map(payload.files.map((file) => [file.clientFileId, file]));
      if (payload.files.length !== sorted.length || byId.size !== sorted.length || sorted.some((image) => {
        const item = byId.get(image.id);
        return !item || !["uploaded", "failed", "rejected"].includes(item.status ?? "") ||
          (item.status === "uploaded" ? typeof item.url !== "string" || !item.url : Boolean(item.url));
      })) {
        return { success: false, code: "UPLOAD_FAILED", message: "The upload result is incomplete. Check Manage Inventory before retrying.", items: [] };
      }
      const items: ListingUploadItemResult[] = sorted.map((image) => {
        const result = byId.get(image.id);
        return { imageId: image.id, order: image.order, success: result?.status === "uploaded" && Boolean(result.url),
          ...(result?.url ? { url: result.url } : {}),
          ...(result?.status !== "uploaded" ? { message: result?.error?.message ?? "Image was not confirmed as uploaded." } : {}) };
      });
      if (items.some((item) => !item.success)) {
        return { success: false, code: "UPLOAD_FAILED", message: "Some images did not upload. You can retry the failed images without recreating the vehicle.", items };
      }
      return { success: true, items, mock: false };
    } catch {
      return { success: false, code: "UPLOAD_FAILED", message: "Image upload was interrupted. Check the vehicle images before retrying.", items: [] };
    } finally {
      this.uploadInFlight = false;
    }
  }
}

export function createListingUploadService(options: { request?: typeof authenticatedApiRequest } = {}): ListingUploadService {
  return new LiveListingUploadService(options.request);
}
