-- CreateTable
CREATE TABLE "pre_account_prints" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "order_id" INTEGER NOT NULL,
    "split_id" INTEGER,
    "printed_by" INTEGER,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "items_count" INTEGER NOT NULL,
    "paper_width_mm" SMALLINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pre_account_prints_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pre_account_prints_tenant_id_order_id_idx" ON "pre_account_prints"("tenant_id", "order_id");

-- AddForeignKey
ALTER TABLE "pre_account_prints" ADD CONSTRAINT "pre_account_prints_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_account_prints" ADD CONSTRAINT "pre_account_prints_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_account_prints" ADD CONSTRAINT "pre_account_prints_split_id_fkey" FOREIGN KEY ("split_id") REFERENCES "order_splits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pre_account_prints" ADD CONSTRAINT "pre_account_prints_printed_by_fkey" FOREIGN KEY ("printed_by") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

