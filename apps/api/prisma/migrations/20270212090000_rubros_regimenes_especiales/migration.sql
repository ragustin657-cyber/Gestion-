-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RubroExentoGanancias" ADD VALUE 'TIERRA_DEL_FUEGO';
ALTER TYPE "RubroExentoGanancias" ADD VALUE 'PETROLEROS_POZO';
ALTER TYPE "RubroExentoGanancias" ADD VALUE 'PODER_JUDICIAL';

