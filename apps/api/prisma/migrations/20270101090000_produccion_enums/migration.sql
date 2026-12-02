-- CreateEnum
CREATE TYPE "EstadoOrdenProduccion" AS ENUM ('PENDIENTE', 'EN_CURSO', 'TERMINADA', 'CERRADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoParteProduccion" AS ENUM ('VIGENTE', 'ANULADA');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoMovimientoStock" ADD VALUE 'PRODUCCION_CONSUMO';
ALTER TYPE "TipoMovimientoStock" ADD VALUE 'PRODUCCION_ALTA';
