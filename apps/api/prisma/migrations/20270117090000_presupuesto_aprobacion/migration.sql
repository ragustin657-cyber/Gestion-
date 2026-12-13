-- CreateEnum
CREATE TYPE "EstadoPresupuesto" AS ENUM ('BORRADOR', 'PRESENTADO', 'APROBADO', 'RECHAZADO');

-- AlterTable
ALTER TABLE "Presupuesto" ADD COLUMN     "aprobadoEn" TIMESTAMP(3),
ADD COLUMN     "aprobadoPor" UUID,
ADD COLUMN     "estado" "EstadoPresupuesto" NOT NULL DEFAULT 'BORRADOR',
ADD COLUMN     "motivoRechazo" TEXT,
ADD COLUMN     "presentadoEn" TIMESTAMP(3),
ADD COLUMN     "presentadoPor" UUID;


-- Los presupuestos vigentes ya estaban en uso: quedan aprobados.
UPDATE "Presupuesto" SET "estado" = 'APROBADO', "aprobadoEn" = CURRENT_TIMESTAMP WHERE "vigente" = true;
