-- Un premio vigente por vendedor, tipo y período
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_premio_unico" ON "LiquidacionComisionesRenglon"("vendedorId", "tipo", "periodo") WHERE "tipo" IN ('ESCALA', 'OBJETIVO') AND NOT "anulado";
