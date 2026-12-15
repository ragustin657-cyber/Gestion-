-- AlterTable
ALTER TABLE "ComprobanteVenta" ADD COLUMN     "vendedoresAdicionales" JSONB NOT NULL DEFAULT '[]';


-- E110: un renglón vigente por aplicación (o comprobante) y vendedor
DROP INDEX "LiquidacionComisionesRenglon_cobro_unico";
DROP INDEX "LiquidacionComisionesRenglon_anulacion_unica";
DROP INDEX "LiquidacionComisionesRenglon_rechazo_unico";
DROP INDEX "LiquidacionComisionesRenglon_comprobante_unico";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_cobro_unico" ON "LiquidacionComisionesRenglon"("aplicacionId", "vendedorId") WHERE "tipo" = 'COBRO' AND NOT "anulado";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_anulacion_unica" ON "LiquidacionComisionesRenglon"("aplicacionId", "vendedorId") WHERE "tipo" = 'ANULACION' AND NOT "anulado";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_rechazo_unico" ON "LiquidacionComisionesRenglon"("chequeId", "aplicacionId", "vendedorId") WHERE "tipo" = 'RECHAZO' AND NOT "anulado";
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_comprobante_unico" ON "LiquidacionComisionesRenglon"("comprobanteId", "vendedorId") WHERE "tipo" IN ('FACTURA', 'NOTA_CREDITO') AND NOT "anulado";
