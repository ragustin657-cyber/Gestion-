-- CreateEnum
CREATE TYPE "TipoMejoraBien" AS ENUM ('MEJORA', 'REVALUO');

-- AlterTable
ALTER TABLE "MejoraBienUso" ADD COLUMN     "tipo" "TipoMejoraBien" NOT NULL DEFAULT 'MEJORA';

