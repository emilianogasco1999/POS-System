-- AlterEnum: items taken by a waiter wait as 'draft' until the order is confirmed (additive, no row changes).
ALTER TYPE "PrepStatus" ADD VALUE 'draft' BEFORE 'pending';

-- AlterTable: who loaded each item (used to notify that waiter when it is ready).
ALTER TABLE "order_items" ADD COLUMN "added_by" INTEGER;

-- CreateIndex
CREATE INDEX "order_items_tenant_id_added_by_prep_status_idx" ON "order_items"("tenant_id", "added_by", "prep_status");

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
