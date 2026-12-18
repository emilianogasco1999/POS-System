-- AlterTable: optional person label on each split part.
ALTER TABLE "order_splits" ADD COLUMN "label" VARCHAR(40);

-- CreateTable: items (and partial quantities) assigned to each person in a by-person split.
CREATE TABLE "order_split_items" (
    "id" SERIAL NOT NULL,
    "split_id" INTEGER NOT NULL,
    "order_item_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "order_split_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "order_split_items_split_id_order_item_id_key" ON "order_split_items"("split_id", "order_item_id");

-- AddForeignKey
ALTER TABLE "order_split_items" ADD CONSTRAINT "order_split_items_split_id_fkey" FOREIGN KEY ("split_id") REFERENCES "order_splits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_split_items" ADD CONSTRAINT "order_split_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
