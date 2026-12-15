-- AlterTable
ALTER TABLE "LiquidacionComisionesRenglon" ADD COLUMN     "pendiente" BOOLEAN NOT NULL DEFAULT false;


-- Un premio pagado y, aparte, uno pendiente por vendedor, tipo y período
DROP INDEX "LiquidacionComisionesRenglon_premio_unico";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_premio_unico" ON "LiquidacionComisionesRenglon"("vendedorId", "tipo", "periodo") WHERE "tipo" IN ('ESCALA', 'OBJETIVO') AND NOT "anulado" AND NOT "pendiente";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_premio_pendiente_unico" ON "LiquidacionComisionesRenglon"("vendedorId", "tipo", "periodo") WHERE "tipo" IN ('ESCALA', 'OBJETIVO') AND NOT "anulado" AND "pendiente";
