-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('pos', 'web');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('pickup', 'delivery');

-- AlterTable: tenants get a public slug (backfilled) and an optional WhatsApp number
ALTER TABLE "tenants" ADD COLUMN "slug" VARCHAR(60),
ADD COLUMN "whatsapp_number" VARCHAR(20);

-- Backfill: slugified business name plus the id keeps it unique and stable.
UPDATE "tenants"
SET "slug" = left(
  trim(both '-' from regexp_replace(
    lower(translate("business_name",
      'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
      'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC')),
    '[^a-z0-9]+', '-', 'g')),
  50) || '-' || "id"::text;

ALTER TABLE "tenants" ALTER COLUMN "slug" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- AlterTable: web orders have no register, shift or cashier until accepted
ALTER TABLE "orders" ALTER COLUMN "cash_register_id" DROP NOT NULL,
ALTER COLUMN "cash_shift_id" DROP NOT NULL,
ALTER COLUMN "created_by" DROP NOT NULL,
ADD COLUMN "channel" "OrderChannel" NOT NULL DEFAULT 'pos',
ADD COLUMN "fulfillment" "FulfillmentType",
ADD COLUMN "customer_name" VARCHAR(80),
ADD COLUMN "customer_phone" VARCHAR(30),
ADD COLUMN "delivery_address" VARCHAR(255),
ADD COLUMN "customer_note" VARCHAR(255);

-- CreateIndex
CREATE INDEX "orders_tenant_id_channel_status_idx" ON "orders"("tenant_id", "channel", "status");

-- Optional relations: Prisma expects ON DELETE SET NULL
ALTER TABLE "orders" DROP CONSTRAINT "orders_cash_register_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_cash_shift_id_fkey";
ALTER TABLE "orders" DROP CONSTRAINT "orders_created_by_fkey";
ALTER TABLE "orders" ADD CONSTRAINT "orders_cash_register_id_fkey" FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_cash_shift_id_fkey" FOREIGN KEY ("cash_shift_id") REFERENCES "cash_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
