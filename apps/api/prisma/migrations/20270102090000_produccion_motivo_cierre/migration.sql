-- AlterTable
ALTER TABLE "OrdenProduccion" ADD COLUMN     "motivoCierre" TEXT;


-- E64: el motivo de las órdenes cerradas pasa a su columna
UPDATE "OrdenProduccion" SET "motivoCierre" = "motivoAnulacion", "motivoAnulacion" = NULL WHERE "estado" = 'CERRADA';
