-- AlterEnum
ALTER TYPE "TipoLiquidacion" ADD VALUE 'QUINCENA';

-- AlterTable
ALTER TABLE "Empleado" ADD COLUMN     "pagoQuincenal" BOOLEAN NOT NULL DEFAULT false;

