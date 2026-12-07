-- E68: aprobación multinivel de órdenes de compra y de pago

-- CreateEnum
CREATE TYPE "TipoOrdenAprobacion" AS ENUM ('OC', 'OP');

-- AlterTable
ALTER TABLE "OrdenCompra" ADD COLUMN     "circuito" JSONB;

-- AlterTable
ALTER TABLE "OrdenPago" ADD COLUMN     "circuito" JSONB;

-- CreateTable
CREATE TABLE "TramoAprobacion" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "tipo" "TipoOrdenAprobacion" NOT NULL,
    "desde" DECIMAL(18,2) NOT NULL,
    "niveles" JSONB NOT NULL,

    CONSTRAINT "TramoAprobacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TramoAprobacion_empresaId_tipo_desde_key" ON "TramoAprobacion"("empresaId", "tipo", "desde");

-- El monto límite de cada empresa pasa a un tramo de un nivel sin roles (el mismo comportamiento de hoy)
INSERT INTO "TramoAprobacion" ("id", "empresaId", "tipo", "desde", "niveles")
SELECT gen_random_uuid(), "id", 'OC', "montoAprobacionOc", '[{"nombre":"Aprobación","rolIds":[]}]'::jsonb FROM "Empresa";
INSERT INTO "TramoAprobacion" ("id", "empresaId", "tipo", "desde", "niveles")
SELECT gen_random_uuid(), "id", 'OP', "montoAprobacionOp", '[{"nombre":"Aprobación","rolIds":[]}]'::jsonb FROM "Empresa";

-- Las órdenes que ya esperan aprobación quedan con ese único nivel
UPDATE "OrdenCompra" SET "circuito" = '[{"nombre":"Aprobación","rolIds":[]}]'::jsonb WHERE "estado" = 'PENDIENTE_APROBACION';
UPDATE "OrdenPago" SET "circuito" = '[{"nombre":"Aprobación","rolIds":[]}]'::jsonb WHERE "estado" = 'PENDIENTE_APROBACION';

-- AlterTable
ALTER TABLE "Empresa" DROP COLUMN "montoAprobacionOc",
DROP COLUMN "montoAprobacionOp";
