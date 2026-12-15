-- CreateEnum
CREATE TYPE "MomentoComision" AS ENUM ('COBRADO', 'FACTURADO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoRenglonComision" ADD VALUE 'FACTURA';
ALTER TYPE "TipoRenglonComision" ADD VALUE 'NOTA_CREDITO';

-- AlterTable
ALTER TABLE "ComprobanteVenta" ADD COLUMN     "comisionMomento" "MomentoComision";

-- AlterTable
ALTER TABLE "LiquidacionComisionesRenglon" ALTER COLUMN "aplicacionId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Vendedor" ADD COLUMN     "momentoComision" "MomentoComision" NOT NULL DEFAULT 'COBRADO';

