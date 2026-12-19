-- AlterEnum: items ready at the station can be picked up before being delivered (additive, no row changes).
ALTER TYPE "PrepStatus" ADD VALUE 'picked_up' BEFORE 'delivered';

-- AlterTable: when and who picked up / delivered each item.
ALTER TABLE "order_items" ADD COLUMN "picked_up_at" TIMESTAMP(3),
ADD COLUMN "picked_up_by" INTEGER,
ADD COLUMN "delivered_by" INTEGER;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_picked_up_by_fkey" FOREIGN KEY ("picked_up_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_delivered_by_fkey" FOREIGN KEY ("delivered_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
