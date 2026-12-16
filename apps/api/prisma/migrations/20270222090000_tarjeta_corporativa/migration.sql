-- AlterEnum
ALTER TYPE "TipoMedioPago" ADD VALUE 'TARJETA_CORPORATIVA';

-- AlterTable
ALTER TABLE "OrdenPagoMedio" ADD COLUMN     "tarjetaCorporativaId" UUID;

-- CreateTable
CREATE TABLE "TarjetaCorporativa" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "ultimosDigitos" TEXT,
    "cuentaBancariaId" UUID NOT NULL,
    "cuentaContableId" UUID NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TarjetaCorporativa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsumoTarjetaCorporativa" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "tarjetaId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "descripcion" TEXT NOT NULL,
    "origenTipo" TEXT NOT NULL,
    "origenId" UUID NOT NULL,
    "resumenId" UUID,
    "anulado" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsumoTarjetaCorporativa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResumenTarjetaCorporativa" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "tarjetaId" UUID NOT NULL,
    "fechaCierre" DATE NOT NULL,
    "fechaPago" DATE NOT NULL,
    "cuentaBancariaId" UUID NOT NULL,
    "totalConsumos" DECIMAL(18,2) NOT NULL,
    "cargos" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "ivaCargos" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(18,2) NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PAGADO',
    "asientoId" UUID,
    "asientoAnulacionId" UUID,
    "motivoAnulacion" TEXT,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResumenTarjetaCorporativa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TarjetaCorporativa_empresaId_nombre_key" ON "TarjetaCorporativa"("empresaId", "nombre");

-- CreateIndex
CREATE INDEX "ConsumoTarjetaCorporativa_empresaId_tarjetaId_resumenId_idx" ON "ConsumoTarjetaCorporativa"("empresaId", "tarjetaId", "resumenId");

-- CreateIndex
CREATE INDEX "ConsumoTarjetaCorporativa_empresaId_origenTipo_origenId_idx" ON "ConsumoTarjetaCorporativa"("empresaId", "origenTipo", "origenId");

-- CreateIndex
CREATE INDEX "ResumenTarjetaCorporativa_empresaId_tarjetaId_idx" ON "ResumenTarjetaCorporativa"("empresaId", "tarjetaId");

