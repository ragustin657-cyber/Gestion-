-- CreateEnum
CREATE TYPE "EstadoRendicionFondo" AS ENUM ('BORRADOR', 'PRESENTADA', 'APROBADA', 'ANULADA');

-- AlterTable
ALTER TABLE "Caja" ADD COLUMN     "fondoFijo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "montoFondo" DECIMAL(18,2),
ADD COLUMN     "responsableId" UUID;

-- CreateTable
CREATE TABLE "RendicionFondo" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "cajaId" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "estado" "EstadoRendicionFondo" NOT NULL DEFAULT 'BORRADOR',
    "total" DECIMAL(18,2) NOT NULL,
    "motivoRechazo" TEXT,
    "motivoAnulacion" TEXT,
    "asientoId" UUID,
    "transferenciaId" UUID,
    "creadoPor" UUID NOT NULL,
    "aprobadoPor" UUID,
    "aprobadoEn" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RendicionFondo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RendicionFondoRenglon" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "rendicionId" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "cuentaContableId" UUID NOT NULL,
    "concepto" TEXT NOT NULL,
    "proveedor" TEXT,
    "comprobante" TEXT,
    "importe" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "RendicionFondoRenglon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RendicionFondo_empresaId_cajaId_estado_idx" ON "RendicionFondo"("empresaId", "cajaId", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "RendicionFondo_empresaId_numero_key" ON "RendicionFondo"("empresaId", "numero");

-- AddForeignKey
ALTER TABLE "RendicionFondoRenglon" ADD CONSTRAINT "RendicionFondoRenglon_rendicionId_fkey" FOREIGN KEY ("rendicionId") REFERENCES "RendicionFondo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

