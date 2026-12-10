-- Add optional item notes and order void/cancellation audit fields.

ALTER TABLE "order_items" ADD COLUMN "note" VARCHAR(255);

ALTER TABLE "orders"
ADD COLUMN "cancelled_at" TIMESTAMP(3),
ADD COLUMN "cancelled_by" INTEGER,
ADD COLUMN "authorized_by" INTEGER,
ADD COLUMN "cancel_reason" VARCHAR(255);

ALTER TABLE "orders" ADD CONSTRAINT "orders_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_authorized_by_fkey" FOREIGN KEY ("authorized_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
