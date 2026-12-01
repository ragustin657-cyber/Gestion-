-- AlterTable
ALTER TABLE "ConfigStock" ADD COLUMN     "costoPorDeposito" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SaldoStock" ADD COLUMN     "valor" DECIMAL(18,2) NOT NULL DEFAULT 0;

