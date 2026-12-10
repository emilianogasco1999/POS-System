-- Add CashMovementType enum and cash_movements table for shift cash inflows and outflows.

CREATE TYPE "CashMovementType" AS ENUM ('in', 'out');

CREATE TABLE "cash_movements" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "cash_shift_id" INTEGER NOT NULL,
    "created_by" INTEGER NOT NULL,
    "authorized_by" INTEGER,
    "type" "CashMovementType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cash_movements_tenant_id_cash_shift_id_idx" ON "cash_movements"("tenant_id", "cash_shift_id");

ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_cash_shift_id_fkey" FOREIGN KEY ("cash_shift_id") REFERENCES "cash_shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_authorized_by_fkey" FOREIGN KEY ("authorized_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
