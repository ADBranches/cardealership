# TSK-030 — search and index verification

Source baseline: upstream `main` at `2f4c19e4571651da300fda4bfbd93c7f422a596b`.

## Scope and integration decisions

The canonical `GET /api/cars` previously ignored query parameters and capped
results at 20. The already-existing `analyticsRepository.searchInventory` provides
validated parameterized `WHERE`, allowed sort mapping, filtered `COUNT(*)`, and
`LIMIT/OFFSET`. We reuse it and hydrate the selected vehicles to preserve API
fields (images, specs, numeric price) rather than take the stale implementation
from PR #52. PR #55's unrelated full-server changes are not imported.

The public search repository intentionally excludes unpublished inventory
statuses. Existing clients still receive `success`, `count`, and `cars`, plus
`meta` (`total`, `limit`, `offset`, `returned`, `page`, `totalPages`). Default
sort is newest first (`createdAt desc`), matching the old cars listing.
Supported filters include `make`, `model`, `type`, `category`, `condition`,
`year`, `transmission`, `fuelType`, `minPrice`, `maxPrice`, `minMileage`,
`maxMileage`. Allowed `sortBy`: `price`, `year`, `mileage`, `make`, `model`,
`createdAt`; `sortOrder`: `asc` or `desc`.

## Index changes

The previous schema already defined `idx_cars_make`, `idx_cars_model`,
`idx_cars_price`, `cars_year_idx` and `cars_make_model_idx`. Only
`mileage`, `fuel_type`, and `transmission` definitions are new. The separate
`20261130_tsk030_search_indexes.sql` is the staged upgrade path; do not apply it
against production automatically or without identifying the database.

## Benchmarks — required before claiming performance improvement

Use a separate nonproduction database with representative, synthetic volume.
Capture row count, query, server version, DB settings and EXPLAIN JSON before
migration; use identical SQL parameters after index creation. Example:

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT id, make, model, year, price, mileage, fuel_type, transmission
FROM public.cars
WHERE mileage BETWEEN 20000 AND 70000
  AND fuel_type = 'Diesel'
  AND transmission = 'Automatic'
ORDER BY price ASC, id ASC
LIMIT 20 OFFSET 0;
```

Compare actual execution time, buffer reads, sort method, scans, and whether
indexes are used. Benchmark on representative synthetic volume (tiny test
sets may correctly favor sequential scans). Creating indexes does not itself
prove any speedup. Also test `COUNT(*)` for identical filters, high offsets,
zero matches and invalid request inputs.

## Acceptance still needed

Run targeted unit tests, full backend regressions and disposable native
PostgreSQL integration tests. Verify query/data compatibility on the canonical
`/api/cars` endpoint. Before staging deployment, apply the reviewed index
migration to the **staging database only** and verify required index catalog.
No PR submission or production action occurs in this phase.

## P3A: case-insensitive index alignment

The canonical search predicate uses `lower(fuel_type)` and
`lower(transmission)`. Ordinary indexes on these raw columns were not used
for the P3 queries. The P3A reviewed update retains index names but uses
B-tree expression indexes on `lower(fuel_type)` and `lower(transmission)`.
Do not claim the common-transmission query must use an index: when a value
matches most rows a sequential scan can be the optimal PostgreSQL plan.
Judge the index alignment with selective values plus full-result parity.
These DDL changes are not a production migration authorization.
