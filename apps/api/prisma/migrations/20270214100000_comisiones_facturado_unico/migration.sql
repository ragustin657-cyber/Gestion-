-- E108: un comprobante con comisión al facturar se liquida una sola vez (salvo que se anule la liquidación)
CREATE UNIQUE INDEX "LiquidacionComisionesRenglon_comprobante_unico" ON "LiquidacionComisionesRenglon"("comprobanteId") WHERE "tipo" IN ('FACTURA', 'NOTA_CREDITO') AND NOT "anulado";
