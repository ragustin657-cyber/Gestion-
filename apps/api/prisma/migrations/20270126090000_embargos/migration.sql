-- CreateEnum
CREATE TYPE "TipoEmbargo" AS ENUM ('COMUN', 'ALIMENTOS');

-- AlterEnum
ALTER TYPE "TipoConcepto" ADD VALUE 'EMBARGO';

-- AlterTable
ALTER TABLE "ParametroPrevisional" ADD COLUMN     "salarioMinimo" DECIMAL(18,2);

-- AlterTable
ALTER TABLE "ReciboSueldoRenglon" ADD COLUMN     "embargoId" UUID;

-- CreateTable
CREATE TABLE "Embargo" (
    "id" UUID NOT NULL,
    "empresaId" UUID NOT NULL,
    "empleadoId" UUID NOT NULL,
    "tipo" "TipoEmbargo" NOT NULL,
    "juzgado" TEXT NOT NULL,
    "expediente" TEXT NOT NULL,
    "fechaOficio" DATE NOT NULL,
    "desdeAnio" INTEGER NOT NULL,
    "desdeMes" INTEGER NOT NULL,
    "montoTotal" DECIMAL(18,2),
    "porcentaje" DECIMAL(9,4),
    "importeMensual" DECIMAL(18,2),
    "fechaLevantamiento" DATE,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Embargo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Embargo_empresaId_empleadoId_idx" ON "Embargo"("empresaId", "empleadoId");

-- CreateIndex
CREATE INDEX "ReciboSueldoRenglon_embargoId_idx" ON "ReciboSueldoRenglon"("embargoId");

-- AddForeignKey
ALTER TABLE "ReciboSueldoRenglon" ADD CONSTRAINT "ReciboSueldoRenglon_embargoId_fkey" FOREIGN KEY ("embargoId") REFERENCES "Embargo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

