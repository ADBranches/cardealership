-- TSK-030: explicit migration for an existing, reviewed PostgreSQL target.
-- Run only after independent confirmation of database identity and backups.
-- CONCURRENTLY is intentionally outside a transaction; never run at import/startup.
CREATE INDEX CONCURRENTLY IF NOT EXISTS cars_mileage_idx ON public.cars (mileage);
CREATE INDEX CONCURRENTLY IF NOT EXISTS cars_fuel_type_idx ON public.cars (lower(fuel_type));
CREATE INDEX CONCURRENTLY IF NOT EXISTS cars_transmission_idx ON public.cars (lower(transmission));
