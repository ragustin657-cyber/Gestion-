-- AlterTable
ALTER TABLE "Arqueo" ADD COLUMN     "cierra" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "denominaciones" JSONB,
ADD COLUMN     "motivoReapertura" TEXT,
ADD COLUMN     "reabiertoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AjusteCambioTesoreria" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "detalle" JSONB NOT NULL,
    "asientoId" UUID NOT NULL,
    "anuladoEn" TIMESTAMP(3),
    "creadoPor" UUID NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AjusteCambioTesoreria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AjusteCambioTesoreria_empresaId_numero_key" ON "AjusteCambioTesoreria"("empresaId", "numero");

-- CreateIndex
CREATE INDEX "Arqueo_empresaId_cajaId_cierra_fecha_idx" ON "Arqueo"("empresaId", "cajaId", "cierra", "fecha");

