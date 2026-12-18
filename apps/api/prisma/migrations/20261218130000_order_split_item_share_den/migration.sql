-- AlterTable: denominator for shared items (1 = whole units, 2 = halves, etc.).
ALTER TABLE "order_split_items" ADD COLUMN "share_den" INTEGER NOT NULL DEFAULT 1;
