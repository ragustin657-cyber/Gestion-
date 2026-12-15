-- AlterEnum
ALTER TYPE "EstadoCupon" ADD VALUE 'CONTRACARGO';

-- AlterTable
ALTER TABLE "Tarjeta" ADD COLUMN     "alicuotaIvaCostoFinanciero" DECIMAL(5,2) NOT NULL DEFAULT 10.5,
ADD COLUMN     "planesCuotas" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "ContracargoTarjeta" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "cuponId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "motivo" TEXT NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "cuentaBancariaId" UUID,
    "asientoId" UUID,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContracargoTarjeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContracargoTarjeta_cuponId_key" ON "ContracargoTarjeta"("cuponId");

