-- TSK-031 / PR #64: non-destructive, additive gallery ordering migration.
-- Apply to the isolated staging database only after snapshot and approval;
-- do not run this script automatically or against production.
BEGIN;
ALTER TABLE public.car_images ADD COLUMN IF NOT EXISTS display_order INTEGER;
-- Assign a deterministic legacy order only where no explicit order exists.
-- The backfill is for historical legacy rows; their original display intent
-- cannot be reconstructed beyond insertion order.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY car_id ORDER BY id) - 1 AS legacy_position
  FROM public.car_images
)
UPDATE public.car_images AS images
SET display_order = ranked.legacy_position
FROM ranked
WHERE images.id = ranked.id AND images.display_order IS NULL;
CREATE INDEX IF NOT EXISTS car_images_order_idx
  ON public.car_images (car_id, display_order, id);
COMMIT;
