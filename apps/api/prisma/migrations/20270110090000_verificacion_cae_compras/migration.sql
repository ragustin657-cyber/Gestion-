-- CreateEnum
CREATE TYPE "ModoAutorizacion" AS ENUM ('CAE', 'CAEA', 'CAI');

-- CreateEnum
CREATE TYPE "VerificacionArca" AS ENUM ('VERIFICADO', 'OBSERVADO', 'SIN_VERIFICAR');

-- AlterTable
ALTER TABLE "ComprobanteCompra" ADD COLUMN     "codigoAutorizacion" TEXT,
ADD COLUMN     "modoAutorizacion" "ModoAutorizacion",
ADD COLUMN     "verificacionArca" "VerificacionArca",
ADD COLUMN     "verificacionDetalle" TEXT,
ADD COLUMN     "verificadoEn" TIMESTAMP(3);

