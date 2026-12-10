-- Replace fixed UserRole enum on profiles with editable Role + RolePermission tables.
-- Hand-written to preserve existing profiles: admin -> Administrador, barra -> Cajero.

CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "tenant_id" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "role_permissions" (
    "role_id" INTEGER NOT NULL,
    "permission" VARCHAR(60) NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission")
);

CREATE UNIQUE INDEX "roles_tenant_id_name_key" ON "roles"("tenant_id", "name");

ALTER TABLE "roles" ADD CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed the 6 base roles for every existing tenant
INSERT INTO "roles" ("tenant_id", "name", "is_system")
SELECT t."id", v."name", v."is_system"
FROM "tenants" t
CROSS JOIN (
    VALUES
        ('Administrador', true),
        ('Encargado', false),
        ('Cajero', false),
        ('Mozo', false),
        ('Barra', false),
        ('Cocina', false)
) AS v("name", "is_system");

-- Seed default permissions for each base role
INSERT INTO "role_permissions" ("role_id", "permission")
SELECT r."id", p."permission"
FROM "roles" r
JOIN (
    VALUES
        ('Administrador', 'orders.create'),
        ('Administrador', 'orders.discount'),
        ('Administrador', 'orders.void'),
        ('Administrador', 'orders.reprint'),
        ('Administrador', 'cash.open'),
        ('Administrador', 'cash.close'),
        ('Administrador', 'cash.view_expected'),
        ('Administrador', 'cash.movements'),
        ('Administrador', 'tables.open'),
        ('Administrador', 'tables.move'),
        ('Administrador', 'tables.split'),
        ('Administrador', 'tables.charge'),
        ('Administrador', 'kds.bar'),
        ('Administrador', 'kds.kitchen'),
        ('Administrador', 'kds.ready'),
        ('Administrador', 'catalog.view'),
        ('Administrador', 'catalog.edit'),
        ('Administrador', 'catalog.availability'),
        ('Administrador', 'web_orders.view'),
        ('Administrador', 'web_orders.decide'),
        ('Administrador', 'reports.daily'),
        ('Administrador', 'reports.advanced'),
        ('Administrador', 'reports.export'),
        ('Administrador', 'expenses.create'),
        ('Administrador', 'expenses.view'),
        ('Administrador', 'settings.users'),
        ('Administrador', 'settings.roles'),
        ('Administrador', 'settings.cash_registers'),
        ('Administrador', 'settings.business'),

        ('Encargado', 'orders.create'),
        ('Encargado', 'orders.discount'),
        ('Encargado', 'orders.void'),
        ('Encargado', 'orders.reprint'),
        ('Encargado', 'cash.open'),
        ('Encargado', 'cash.close'),
        ('Encargado', 'cash.view_expected'),
        ('Encargado', 'cash.movements'),
        ('Encargado', 'tables.open'),
        ('Encargado', 'tables.move'),
        ('Encargado', 'tables.split'),
        ('Encargado', 'tables.charge'),
        ('Encargado', 'kds.bar'),
        ('Encargado', 'kds.kitchen'),
        ('Encargado', 'kds.ready'),
        ('Encargado', 'catalog.view'),
        ('Encargado', 'catalog.edit'),
        ('Encargado', 'catalog.availability'),
        ('Encargado', 'web_orders.view'),
        ('Encargado', 'web_orders.decide'),
        ('Encargado', 'reports.daily'),
        ('Encargado', 'reports.advanced'),
        ('Encargado', 'reports.export'),
        ('Encargado', 'expenses.create'),
        ('Encargado', 'expenses.view'),

        ('Cajero', 'orders.create'),
        ('Cajero', 'orders.void'),
        ('Cajero', 'orders.reprint'),
        ('Cajero', 'cash.open'),
        ('Cajero', 'cash.close'),
        ('Cajero', 'catalog.view'),
        ('Cajero', 'web_orders.view'),
        ('Cajero', 'web_orders.decide'),

        ('Mozo', 'tables.open'),
        ('Mozo', 'tables.move'),
        ('Mozo', 'tables.split'),
        ('Mozo', 'catalog.view'),
        ('Mozo', 'kds.ready'),

        ('Barra', 'kds.bar'),
        ('Barra', 'kds.ready'),
        ('Barra', 'catalog.view'),

        ('Cocina', 'kds.kitchen'),
        ('Cocina', 'kds.ready'),
        ('Cocina', 'catalog.view')
) AS p("role_name", "permission")
ON r."name" = p."role_name";

-- Backfill profiles.role_id preserving existing profiles
ALTER TABLE "profiles" ADD COLUMN "role_id" INTEGER;

UPDATE "profiles" p
SET "role_id" = r."id"
FROM "roles" r
WHERE r."tenant_id" = p."tenant_id"
  AND r."name" = CASE WHEN p."role"::text = 'admin' THEN 'Administrador' ELSE 'Cajero' END;

ALTER TABLE "profiles" ALTER COLUMN "role_id" SET NOT NULL;

DROP INDEX "profiles_tenant_id_role_idx";
ALTER TABLE "profiles" DROP COLUMN "role";
DROP TYPE "UserRole";

CREATE INDEX "profiles_tenant_id_role_id_idx" ON "profiles"("tenant_id", "role_id");
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

