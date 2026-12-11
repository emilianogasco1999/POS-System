-- AlterTable: Mercado Pago link per tenant (credentials are stored encrypted by the API)
ALTER TABLE "tenants" ADD COLUMN "mp_access_token_enc" TEXT,
ADD COLUMN "mp_token_last4" VARCHAR(4),
ADD COLUMN "mp_user_id" VARCHAR(30),
ADD COLUMN "mp_store_id" VARCHAR(30),
ADD COLUMN "mp_webhook_secret_enc" TEXT,
ADD COLUMN "mp_linked_at" TIMESTAMP(3);

-- AlterTable: Mercado Pago POS id per cash register
ALTER TABLE "cash_registers" ADD COLUMN "mp_external_pos_id" VARCHAR(40);
