
-- AlterTable
ALTER TABLE "ComprobanteCompra" ADD COLUMN     "devuelveMercaderia" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ComprobanteCompraRenglon" ADD COLUMN     "remitoRenglonId" UUID;

-- AlterTable
ALTER TABLE "RemitoRenglon" ADD COLUMN     "costoUnitario" DECIMAL(18,6),
ADD COLUMN     "importe" DECIMAL(18,2);

