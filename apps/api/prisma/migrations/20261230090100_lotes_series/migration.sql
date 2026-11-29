-- AlterTable
ALTER TABLE "Articulo" ADD COLUMN     "controlLote" "ControlLote" NOT NULL DEFAULT 'NINGUNO',
ADD COLUMN     "exigeVencimiento" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ConfigStock" ADD COLUMN     "lotesVencidos" "ModoStockNegativo" NOT NULL DEFAULT 'AVISAR';

-- AlterTable
ALTER TABLE "MovimientoStock" ADD COLUMN     "loteId" UUID;

-- CreateTable
CREATE TABLE "Lote" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "articuloId" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "vencimiento" DATE,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaldoLote" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "loteId" UUID NOT NULL,
    "depositoId" UUID NOT NULL,
    "articuloId" UUID NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL DEFAULT 0,

    CONSTRAINT "SaldoLote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComprobanteVentaRenglonLote" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "renglonId" UUID NOT NULL,
    "loteId" UUID NOT NULL,
    "cantidad" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "ComprobanteVentaRenglonLote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lote_empresaId_codigo_idx" ON "Lote"("empresaId", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "Lote_empresaId_articuloId_codigo_key" ON "Lote"("empresaId", "articuloId", "codigo");

-- CreateIndex
CREATE INDEX "SaldoLote_empresaId_articuloId_depositoId_idx" ON "SaldoLote"("empresaId", "articuloId", "depositoId");

-- CreateIndex
CREATE UNIQUE INDEX "SaldoLote_empresaId_loteId_depositoId_key" ON "SaldoLote"("empresaId", "loteId", "depositoId");

-- CreateIndex
CREATE INDEX "ComprobanteVentaRenglonLote_empresaId_renglonId_idx" ON "ComprobanteVentaRenglonLote"("empresaId", "renglonId");

-- CreateIndex
CREATE INDEX "MovimientoStock_empresaId_loteId_idx" ON "MovimientoStock"("empresaId", "loteId");

