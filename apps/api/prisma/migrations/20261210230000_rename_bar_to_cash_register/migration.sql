-- Rename Bar (bars) -> CashRegister (cash_registers) preserving existing rows, IDs, constraints, indexes, and sequences.

ALTER TABLE "tenants" RENAME COLUMN "max_bars" TO "max_cash_registers";

ALTER TABLE "bars" RENAME TO "cash_registers";
ALTER TABLE "cash_registers" RENAME CONSTRAINT "bars_pkey" TO "cash_registers_pkey";
ALTER TABLE "cash_registers" RENAME CONSTRAINT "bars_tenant_id_fkey" TO "cash_registers_tenant_id_fkey";
ALTER INDEX "bars_tenant_id_name_key" RENAME TO "cash_registers_tenant_id_name_key";
ALTER SEQUENCE "bars_id_seq" RENAME TO "cash_registers_id_seq";

ALTER TABLE "cash_shifts" RENAME COLUMN "bar_id" TO "cash_register_id";
ALTER TABLE "cash_shifts" RENAME CONSTRAINT "cash_shifts_bar_id_fkey" TO "cash_shifts_cash_register_id_fkey";
ALTER INDEX "cash_shifts_tenant_id_bar_id_status_idx" RENAME TO "cash_shifts_tenant_id_cash_register_id_status_idx";

ALTER TABLE "orders" RENAME COLUMN "bar_id" TO "cash_register_id";
ALTER TABLE "orders" RENAME CONSTRAINT "orders_bar_id_fkey" TO "orders_cash_register_id_fkey";
ALTER INDEX "orders_tenant_id_bar_id_created_at_idx" RENAME TO "orders_tenant_id_cash_register_id_created_at_idx";

