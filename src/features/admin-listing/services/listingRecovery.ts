import type { ListingDraft, SelectedListingImage } from "../types";
import type { ListingSubmissionCheckpoint } from "./listingSubmissionCoordinator";

export const RECOVERY_KEY = "panda-listing-submission-checkpoint-v1";
type Entry = { id: string; digest: string; order: number };
export type RecoveryJournal = {
  version: 2;
  owner: string;
  draft: string;
  manifest: Entry[];
  stage: "pending" | "partial";
  checkpoint: ListingSubmissionCheckpoint;
};
export type RecoveryState = { kind: "none" } | { kind: "blocked" } | { kind: "journal"; journal: RecoveryJournal };

const idValid = (id: unknown): id is string => typeof id === "string" && id.length > 0 && id.length <= 200;
const listingIdValid = (id: unknown): id is string => typeof id === "string" && /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0;
const unique = (values: string[]) => new Set(values).size === values.length;
export function draftSignature(draft: ListingDraft): string {
  return JSON.stringify(Object.entries(draft).sort(([a], [b]) => a.localeCompare(b)));
}
async function digestFile(file: File): Promise<string> {
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("Invalid recovery image size.");
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function createManifest(images: SelectedListingImage[]): Promise<Entry[]> {
  if (images.length > 10) throw new Error("Too many images.");
  const entries: Entry[] = [];
  for (const [index, image] of [...images].sort((a, b) => a.order - b.order).entries()) {
    if (!idValid(image.id) || image.order !== index) throw new Error("Invalid image order.");
    entries.push({ id: image.id, order: index, digest: await digestFile(image.file) });
  }
  if (!unique(entries.map((x) => x.id)) || !unique(entries.map((x) => x.digest))) throw new Error("Select distinct image files.");
  return entries;
}
export function completePartition(manifest: Entry[], checkpoint: ListingSubmissionCheckpoint): boolean {
  if (!listingIdValid(checkpoint.listingId)) return false;
  const ids = [...checkpoint.uploadedImageIds, ...checkpoint.failedImageIds];
  return ids.length === manifest.length && unique(ids) && manifest.every((x) => ids.includes(x.id));
}
export function readRecovery(storage: Pick<Storage, "getItem">): RecoveryState {
  try {
    const raw = storage.getItem(RECOVERY_KEY);
    if (raw === null) return { kind: "none" };
    const j = JSON.parse(raw) as RecoveryJournal;
    if (!j || j.version !== 2 || !idValid(j.owner) || typeof j.draft !== "string" || j.draft.length > 50000 || !Array.isArray(j.manifest) || j.manifest.length > 10 || !["pending", "partial"].includes(j.stage)) return { kind: "blocked" };
    if (!j.manifest.every((x, i) => x && idValid(x.id) && x.order === i && typeof x.digest === "string" && /^[a-f0-9]{64}$/.test(x.digest)) || !unique(j.manifest.map(x => x.id)) || !unique(j.manifest.map(x => x.digest))) return { kind: "blocked" };
    if (!j.checkpoint || !Array.isArray(j.checkpoint.uploadedImageIds) || !Array.isArray(j.checkpoint.failedImageIds) || ![...j.checkpoint.uploadedImageIds, ...j.checkpoint.failedImageIds].every(idValid)) return { kind: "blocked" };
    if (j.stage === "partial" && (!completePartition(j.manifest, j.checkpoint) || !j.checkpoint.failedImageIds.length)) return { kind: "blocked" };
    return { kind: "journal", journal: j };
  } catch { return { kind: "blocked" }; }
}
export async function restoreImageIdentity(j: RecoveryJournal, owner: string, draft: ListingDraft, images: SelectedListingImage[]): Promise<SelectedListingImage[]> {
  if (j.stage !== "partial" || j.owner !== owner || j.draft !== draftSignature(draft) || !completePartition(j.manifest, j.checkpoint)) throw new Error("Recovery does not match this administrator and draft.");
  const current = await createManifest(images);
  if (current.length !== j.manifest.length || j.manifest.some(x => !current.some(y => y.digest === x.digest))) throw new Error("Reselect every original image, including already uploaded images.");
  return j.manifest.map(x => {
    const match = current.find(y => y.digest === x.digest)!;
    const image = images.find(y => y.id === match.id)!;
    return { ...image, id: x.id, order: x.order, imageType: x.order === 0 ? "primary" : "general" };
  });
}
