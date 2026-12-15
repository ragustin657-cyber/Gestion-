-- AlterTable
ALTER TABLE "ConfigIntereses" ADD COLUMN     "chequesRechazados" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "compuesto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tramos" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "LiquidacionInteresesRenglon" ADD COLUMN     "origenTipo" TEXT NOT NULL DEFAULT 'VENTA',
ADD COLUMN     "tasa" DECIMAL(5,2);

-- AlterTable
ALTER TABLE "Tercero" ADD COLUMN     "tasaInteresMensual" DECIMAL(5,2);

