-- Contracted plan per business; existing businesses start on standard.
CREATE TYPE "TenantPlan" AS ENUM ('standard', 'premium');

ALTER TABLE "tenants" ADD COLUMN "plan" "TenantPlan" NOT NULL DEFAULT 'standard';
