# Entrega 108 — Comisiones sobre lo facturado

Pendiente 47: «comisión sobre lo facturado» (lo cobrado es lo de hoy, E24; el margen se hizo en la 107).

## Qué se construye
1. **Momento de la comisión del vendedor:** `Vendedor.momentoComision` COBRADO (hoy) o FACTURADO.
2. **Se fija en el comprobante:** al autorizar, `ComprobanteVenta.comisionMomento` copia el del vendedor (como el porcentaje). Los comprobantes anteriores (null) son COBRADO. Cambiar el vendedor después no mueve comprobantes ya autorizados (no hay doble comisión ni comisión perdida).
3. **Liquidación de los FACTURADO:** en el mes de la fecha del comprobante (hasta el fin de mes, los no liquidados de meses anteriores también):
   - factura o ND autorizada: renglón FACTURA con la comisión del comprobante (`comisionImporte`, E107) en pesos (× cotización);
   - NC con vendedor de un comprobante FACTURADO: renglón NOTA_CREDITO que descuenta neto de la NC (pesos) × porcentaje efectivo del asociado (comisión / neto).
   Los cobros, anulaciones de cobro y cheques rechazados de estos comprobantes no generan renglones.
4. **Renglón sin aplicación:** `LiquidacionComisionesRenglon.aplicacionId` pasa a opcional; los nuevos tipos se identifican por el comprobante. Anular la liquidación libera los renglones (como hoy).
5. **Web:** «Momento de la comisión» (Sobre lo cobrado / Sobre lo facturado) en el vendedor; el detalle nombra los tipos nuevos.

## Fuera de alcance
Escalas, objetivos, varios vendedores, asiento.
