-- Generalize the drinks catalog into products with categories and a preparation station.
-- Hand-written to keep existing rows: drinks become products in a "Bebidas" category at the bar station.

-- CreateEnum
CREATE TYPE "ProductStation" AS ENUM ('bar', 'kitchen');

-- CreateTable
CREATE TABLE "categories" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "categories_tenant_id_name_key" ON "categories"("tenant_id", "name");

ALTER TABLE "categories" ADD CONSTRAINT "categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rename drinks -> products, keeping data and ids
ALTER TABLE "drinks" RENAME TO "products";
ALTER TABLE "products" RENAME CONSTRAINT "drinks_pkey" TO "products_pkey";
ALTER TABLE "products" RENAME CONSTRAINT "drinks_tenant_id_fkey" TO "products_tenant_id_fkey";
ALTER INDEX "drinks_tenant_id_is_available_idx" RENAME TO "products_tenant_id_is_available_idx";
ALTER SEQUENCE "drinks_id_seq" RENAME TO "products_id_seq";

ALTER TABLE "products" ADD COLUMN "category_id" INTEGER;
ALTER TABLE "products" ADD COLUMN "station" "ProductStation" NOT NULL DEFAULT 'bar';

-- Data migration: one "Bebidas" category per tenant that already has drinks
INSERT INTO "categories" ("tenant_id", "name", "sort_order")
SELECT DISTINCT "tenant_id", 'Bebidas', 0 FROM "products";

UPDATE "products" AS p
SET "category_id" = c."id"
FROM "categories" AS c
WHERE c."tenant_id" = p."tenant_id" AND c."name" = 'Bebidas';

ALTER TABLE "products" ALTER COLUMN "category_id" SET NOT NULL;

CREATE INDEX "products_category_id_idx" ON "products"("category_id");

ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Order items now reference products
ALTER TABLE "order_items" RENAME COLUMN "drink_id" TO "product_id";
ALTER TABLE "order_items" RENAME COLUMN "drink_name_snapshot" TO "product_name_snapshot";
ALTER TABLE "order_items" RENAME CONSTRAINT "order_items_drink_id_fkey" TO "order_items_product_id_fkey";
