-- CreateEnum
CREATE TYPE "TipoFormatoPago" AS ENUM ('ANCHO_FIJO', 'SEPARADO');

-- CreateEnum
CREATE TYPE "EstadoLotePago" AS ENUM ('GENERADO', 'CONFIRMADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "ResultadoLotePago" AS ENUM ('PAGADA', 'RECHAZADA');

-- AlterEnum
ALTER TYPE "EstadoOP" ADD VALUE 'ENVIADA_BANCO';

-- AlterTable
ALTER TABLE "Tercero" ADD COLUMN     "alias" TEXT,
ADD COLUMN     "cbu" TEXT;

-- CreateTable
CREATE TABLE "FormatoPagoBanco" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "cuentaBancariaId" UUID NOT NULL,
    "tipo" "TipoFormatoPago" NOT NULL,
    "separador" TEXT,
    "extension" TEXT NOT NULL,
    "cabecera" JSONB NOT NULL,
    "detalle" JSONB NOT NULL,
    "pie" JSONB NOT NULL,

    CONSTRAINT "FormatoPagoBanco_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LotePago" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "cuentaBancariaId" UUID NOT NULL,
    "fechaPago" DATE NOT NULL,
    "estado" "EstadoLotePago" NOT NULL DEFAULT 'GENERADO',
    "cantidad" INTEGER NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "nombreArchivo" TEXT NOT NULL,
    "archivo" BYTEA NOT NULL,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmadoPor" TEXT,
    "confirmadoEn" TIMESTAMP(3),
    "motivoAnulacion" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LotePago_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LotePagoOrden" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "lotePagoId" UUID NOT NULL,
    "ordenPagoId" UUID NOT NULL,
    "importe" DECIMAL(18,2) NOT NULL,
    "cbu" TEXT NOT NULL,
    "cuit" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "resultado" "ResultadoLotePago",
    "motivoRechazo" TEXT,

    CONSTRAINT "LotePagoOrden_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FormatoPagoBanco_cuentaBancariaId_key" ON "FormatoPagoBanco"("cuentaBancariaId");

-- CreateIndex
CREATE UNIQUE INDEX "LotePago_empresaId_numero_key" ON "LotePago"("empresaId", "numero");

-- CreateIndex
CREATE INDEX "LotePagoOrden_ordenPagoId_idx" ON "LotePagoOrden"("ordenPagoId");

-- AddForeignKey
ALTER TABLE "LotePagoOrden" ADD CONSTRAINT "LotePagoOrden_lotePagoId_fkey" FOREIGN KEY ("lotePagoId") REFERENCES "LotePago"("id") ON DELETE CASCADE ON UPDATE CASCADE;

