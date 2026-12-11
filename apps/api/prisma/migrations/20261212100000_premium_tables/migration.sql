-- CreateEnum
CREATE TYPE "PrepStatus" AS ENUM ('pending', 'ready', 'delivered');

-- CreateEnum
CREATE TYPE "SplitStatus" AS ENUM ('pending', 'paid');

-- CreateTable
CREATE TABLE "tables" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "area" VARCHAR(40),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tables_pkey" PRIMARY KEY ("id")
);

-- AlterTable: orders (table or named account)
ALTER TABLE "orders" ADD COLUMN "account_name" VARCHAR(60),
ADD COLUMN "table_id" INTEGER;

-- AlterTable: order_items. Existing rows are sales that were already served: they are backfilled as
-- 'delivered' (except those of orders still 'pending', see below) (so they never reach the kitchen display) and their station comes from the product.
ALTER TABLE "order_items" ADD COLUMN "station" "ProductStation",
ADD COLUMN "prep_status" "PrepStatus" NOT NULL DEFAULT 'delivered',
ADD COLUMN "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "ready_at" TIMESTAMP(3),
ADD COLUMN "delivered_at" TIMESTAMP(3);

UPDATE "order_items" oi SET "station" = p."station" FROM "products" p WHERE p."id" = oi."product_id";
UPDATE "order_items" oi SET "sent_at" = o."created_at", "delivered_at" = o."created_at"
  FROM "orders" o WHERE o."id" = oi."order_id";
-- Items of web orders still waiting to be accepted ('pending') were never served: they stay 'pending'
-- so they reach the kitchen/bar display once the order is accepted.
UPDATE "order_items" oi SET "prep_status" = 'pending', "delivered_at" = NULL
  FROM "orders" o WHERE o."id" = oi."order_id" AND o."status" = 'pending';

ALTER TABLE "order_items" ALTER COLUMN "station" SET NOT NULL;
-- New items start pending in the kitchen/bar.
ALTER TABLE "order_items" ALTER COLUMN "prep_status" SET DEFAULT 'pending';

-- CreateTable
CREATE TABLE "order_splits" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "order_id" INTEGER NOT NULL,
    "part_number" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "SplitStatus" NOT NULL DEFAULT 'pending',
    "payment_method" "PaymentMethod",
    "paid_at" TIMESTAMP(3),
    "cash_shift_id" INTEGER,
    "paid_by" INTEGER,

    CONSTRAINT "order_splits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tables_tenant_id_name_key" ON "tables"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "order_splits_tenant_id_cash_shift_id_idx" ON "order_splits"("tenant_id", "cash_shift_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_splits_order_id_part_number_key" ON "order_splits"("order_id", "part_number");

-- CreateIndex
CREATE INDEX "order_items_tenant_id_station_prep_status_idx" ON "order_items"("tenant_id", "station", "prep_status");

-- At most one open order per table. Prisma cannot model a partial unique index.
CREATE UNIQUE INDEX "orders_open_table_key" ON "orders"("tenant_id", "table_id")
  WHERE "status" = 'open' AND "table_id" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tables" ADD CONSTRAINT "tables_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_splits" ADD CONSTRAINT "order_splits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_splits" ADD CONSTRAINT "order_splits_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_splits" ADD CONSTRAINT "order_splits_cash_shift_id_fkey" FOREIGN KEY ("cash_shift_id") REFERENCES "cash_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_splits" ADD CONSTRAINT "order_splits_paid_by_fkey" FOREIGN KEY ("paid_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
