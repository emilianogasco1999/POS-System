-- AlterTable: optional amount the customer pays with in cash on web orders (for change calculation).
ALTER TABLE "orders" ADD COLUMN "cash_paid_with" DECIMAL(12, 2);
