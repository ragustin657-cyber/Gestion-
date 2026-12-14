-- CreateEnum
CREATE TYPE "FormaRemuneracion" AS ENUM ('MENSUAL', 'DIARIA', 'HORARIA');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoNovedad" ADD VALUE 'DIAS_TRABAJADOS';
ALTER TYPE "TipoNovedad" ADD VALUE 'HORAS_TRABAJADAS';

-- AlterTable
ALTER TABLE "Categoria" ADD COLUMN     "remuneracion" "FormaRemuneracion" NOT NULL DEFAULT 'MENSUAL';

