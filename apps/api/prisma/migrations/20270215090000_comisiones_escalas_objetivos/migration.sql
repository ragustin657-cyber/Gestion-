-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoRenglonComision" ADD VALUE 'ESCALA';
ALTER TYPE "TipoRenglonComision" ADD VALUE 'OBJETIVO';

-- AlterTable
ALTER TABLE "LiquidacionComisionesRenglon" ADD COLUMN     "periodo" INTEGER,
ALTER COLUMN "comprobanteId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Vendedor" ADD COLUMN     "escalas" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "ObjetivoVendedor" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "vendedorId" UUID NOT NULL,
    "anio" INTEGER NOT NULL,
    "mes" INTEGER NOT NULL,
    "monto" DECIMAL(18,2) NOT NULL,
    "premio" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "ObjetivoVendedor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ObjetivoVendedor_empresaId_anio_mes_idx" ON "ObjetivoVendedor"("empresaId", "anio", "mes");

-- CreateIndex
CREATE UNIQUE INDEX "ObjetivoVendedor_empresaId_vendedorId_anio_mes_key" ON "ObjetivoVendedor"("empresaId", "vendedorId", "anio", "mes");
