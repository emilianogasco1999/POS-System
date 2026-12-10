-- Order lifecycle: open -> pending -> paid | cancelled.
-- Renaming the enum value keeps every existing "completed" sale, which becomes "paid" in place.
ALTER TYPE "OrderStatus" RENAME VALUE 'completed' TO 'paid';
ALTER TYPE "OrderStatus" ADD VALUE 'open' BEFORE 'paid';
ALTER TYPE "OrderStatus" ADD VALUE 'pending' BEFORE 'paid';

ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'paid';
