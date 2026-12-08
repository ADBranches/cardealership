import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "../../auth/hooks";
import { useListingWizard } from "../hooks/useListingWizard";
import { createListingService } from "../services/listingApi";
import { createListingUploadService } from "../services/listingUploadApi";
import { createEmptySubmissionCheckpoint, createListingSubmissionCoordinator, type ListingSubmissionResult } from "../services/listingSubmissionCoordinator";
import type { ListingFieldErrors } from "../types";
import { RECOVERY_KEY, createManifest, draftSignature, completePartition, readRecovery, restoreImageIdentity, type RecoveryJournal, type RecoveryState } from "../services/listingRecovery";
import { AssetUploadStep } from "./AssetUploadStep";
import { CoreDetailsStep } from "./CoreDetailsStep";
import { ListingWizardErrors } from "./ListingWizardErrors";
import { ListingWizardProgress } from "./ListingWizardProgress";
import { ReviewPublishStep } from "./ReviewPublishStep";
import { SpecificationsStep } from "./SpecificationsStep";

type ListingWizardProps = { maximumImages: number; onPublishSuccess?: () => void };

export function ListingWizard({ maximumImages, onPublishSuccess }: ListingWizardProps) {
  const { accessToken, logout, user } = useAuth();
  const { state, updateField, setImages, next, back, goToStep, setServerErrors, beginSubmission, finishSubmission, reset } = useListingWizard();
  const [submissionResult, setSubmissionResult] = useState<ListingSubmissionResult | null>(null);
  const [recovery, setRecovery] = useState<RecoveryState>(() => {
    try { return readRecovery(sessionStorage); } catch { return { kind: "blocked" }; }
  });
  const busyRef = useRef(false);
  const coordinatorRef = useRef(createListingSubmissionCoordinator({ listingService: createListingService(), uploadService: createListingUploadService() }));
  const combinedErrors: ListingFieldErrors = { ...state.serverErrors, ...state.clientErrors };
  const isFirstStep = state.currentStep === "core-details";
  const canContinue = state.currentStep !== "review";
  const owner = user ? String(user.id) : "";

  function saveJournal(journal: RecoveryJournal) {
    sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(journal));
    setRecovery({ kind: "journal", journal });
  }
  function clearJournal() {
    sessionStorage.removeItem(RECOVERY_KEY);
    setRecovery({ kind: "none" });
  }
  function discardLocalRecovery() {
    if (busyRef.current || !owner || !window.confirm("Only continue if you have checked Manage Inventory and reconciled any vehicle or images created by the previous request. This clears the local draft; it does not delete any server records.")) return;
    try { clearJournal(); reset(); setSubmissionResult(null); }
    catch { setServerErrors({ images: "Browser recovery storage is unavailable. No server records were changed." }); }
  }

  async function handlePublish() {
    if (busyRef.current || !owner || !accessToken) return;
    // Re-read immediately before writing: another mount may have left a journal.
    let current: RecoveryState;
    try { current = readRecovery(sessionStorage); } catch { current = { kind: "blocked" }; }
    setRecovery(current);
    if (current.kind === "blocked" || (current.kind === "journal" && (current.journal.stage === "pending" || current.journal.owner !== owner))) {
      setServerErrors({ images: "A prior submission must be reconciled in Manage Inventory before starting another request." });
      return;
    }
    if (!beginSubmission()) return;
    busyRef.current = true;
    try {
      let images = state.images;
      let journal: RecoveryJournal;
      try {
        if (current.kind === "journal") {
          images = await restoreImageIdentity(current.journal, owner, state.draft, images);
          journal = current.journal;
        } else {
          journal = { version: 2, owner, draft: draftSignature(state.draft), manifest: await createManifest(images), stage: "pending", checkpoint: createEmptySubmissionCheckpoint() };
        }
        // Persist before any POST. If storage fails, no mutation is attempted.
        saveJournal({ ...journal, stage: "pending" });
      } catch {
        setServerErrors({ images: "Recovery could not be verified. Reselect all original images with the unchanged vehicle details, or check Manage Inventory before clearing recovery. No publication request was sent." });
        return;
      }
      const result = await coordinatorRef.current.submit({ accessToken, input: { draft: state.draft, images }, checkpoint: journal.checkpoint });
      setSubmissionResult(result);
      if (result.success && completePartition(journal.manifest, result.checkpoint) && result.checkpoint.failedImageIds.length === 0) {
        clearJournal(); reset(); onPublishSuccess?.(); return;
      }
      if (!result.success && result.code === "UPLOAD_FAILED" && completePartition(journal.manifest, result.checkpoint) && result.checkpoint.failedImageIds.length > 0) {
        saveJournal({ ...journal, stage: "partial", checkpoint: result.checkpoint });
      } else if (!result.success && !journal.checkpoint.listingId && !result.checkpoint.listingId && ["VALIDATION_FAILED", "UNAUTHORIZED", "MFA_REQUIRED"].includes(result.code)) {
        // These are explicit pre-creation rejection responses.
        clearJournal();
      } else {
        // Ambiguous result: keep pending journal, require inventory reconciliation.
        saveJournal({ ...journal, stage: "pending", checkpoint: result.checkpoint });
      }
      if (!result.success) {
        setServerErrors(result.fieldErrors ?? {});
        if (result.code === "UNAUTHORIZED" || result.code === "SESSION_EXPIRED") logout();
      } else {
        setSubmissionResult(null);
        setServerErrors({ images: "Publication could not be fully verified. Check Manage Inventory before retrying." });
      }
    } catch {
      setSubmissionResult(null);
      setServerErrors({ images: "Publication state is uncertain. Check Manage Inventory before retrying." });
    } finally { busyRef.current = false; finishSubmission(); }
  }

  return <section className="rounded-lg border border-border bg-card p-4 sm:p-6 md:p-8" aria-labelledby="listing-wizard-title">
    <header className="mb-8"><p className="mb-3 text-sm font-bold uppercase tracking-[0.3em] text-primary">Add inventory</p><h2 id="listing-wizard-title" className="text-2xl font-bold sm:text-3xl">Add new vehicle</h2><p className="mt-2 max-w-3xl text-muted-foreground">Enter, review, and publish verified vehicle information through the recoverable submission workflow.</p></header>
    {recovery.kind !== "none" && <div role="alert" className="mb-6 rounded-lg border border-amber-500/50 p-4 text-sm">
      {recovery.kind === "journal" && recovery.journal.stage === "partial" && recovery.journal.owner === owner
        ? <p>A vehicle was created and some image results were confirmed. Reselect all original image files, including those already uploaded, and keep the vehicle details unchanged. Publication will restore the original image order and retry only acknowledged failed images.</p>
        : <p>A previous publication may be incomplete or its recovery state cannot be verified. Check Manage Inventory and reconcile any existing vehicle and images before starting another publication. Automatic retry is blocked.</p>}
      <Button type="button" variant="outline" className="mt-3" disabled={state.isSubmitting} onClick={discardLocalRecovery}>Clear recovery after inventory review</Button>
    </div>}
    <ListingWizardProgress currentStep={state.currentStep} completedSteps={state.completedSteps} onStepSelect={goToStep} />
    <div className="mt-8 space-y-6"><ListingWizardErrors clientErrors={state.clientErrors} serverErrors={state.serverErrors} />
      {state.currentStep === "core-details" && <CoreDetailsStep draft={state.draft} errors={combinedErrors} onChange={updateField} />}
      {state.currentStep === "specifications" && <SpecificationsStep draft={state.draft} errors={combinedErrors} onChange={updateField} />}
      {state.currentStep === "assets" && <AssetUploadStep images={state.images} maximumFiles={maximumImages} onImagesChange={setImages} />}
      {state.currentStep === "review" && <ReviewPublishStep draft={state.draft} images={state.images} result={submissionResult} isSubmitting={state.isSubmitting} onPublish={() => void handlePublish()} />}
      <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between"><Button type="button" variant="outline" onClick={back} disabled={isFirstStep || state.isSubmitting}>Back</Button>{canContinue && <Button type="button" onClick={next} disabled={state.isSubmitting}>Continue</Button>}</div>
    </div>
  </section>;
}
