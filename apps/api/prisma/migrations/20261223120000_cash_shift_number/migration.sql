-- Per-tenant correlative number of a cash shift (the global id kept leaking other tenants' volume).
ALTER TABLE "cash_shifts" ADD COLUMN "shift_number" INTEGER;

-- Backfill: number each tenant's shifts from 1 in the order they were opened.
UPDATE "cash_shifts" AS cs
SET "shift_number" = numbered.n
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "tenant_id" ORDER BY "opened_at", "id") AS n
  FROM "cash_shifts"
) AS numbered
WHERE cs."id" = numbered."id";

ALTER TABLE "cash_shifts" ALTER COLUMN "shift_number" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "cash_shifts_tenant_id_shift_number_key" ON "cash_shifts"("tenant_id", "shift_number");
