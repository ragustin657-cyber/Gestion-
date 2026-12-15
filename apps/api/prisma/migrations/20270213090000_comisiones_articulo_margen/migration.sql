-- CreateEnum
CREATE TYPE "BaseComision" AS ENUM ('NETO', 'MARGEN');

-- AlterTable
ALTER TABLE "Articulo" ADD COLUMN     "comisionPct" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "ComprobanteVenta" ADD COLUMN     "comisionImporte" DECIMAL(18,2);

-- AlterTable
ALTER TABLE "RubroArticulo" ADD COLUMN     "comisionPct" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "Vendedor" ADD COLUMN     "baseComision" "BaseComision" NOT NULL DEFAULT 'NETO';

