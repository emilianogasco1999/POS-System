-- AlterTable
ALTER TABLE "tenants" ADD COLUMN "subscription_starts_at" DATE,
ADD COLUMN "subscription_ends_at" DATE;

-- Existing bars started the day they were created.
UPDATE "tenants" SET "subscription_starts_at" = "created_at"::date;
