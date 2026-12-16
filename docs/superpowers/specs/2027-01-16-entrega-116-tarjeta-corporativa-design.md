# Entrega 116 — Pagos con tarjeta corporativa

**Por qué:** último pendiente del ítem 50 (Tarjetas). Hoy una orden de pago solo se puede pagar con transferencia, cheque, efectivo o cheque de terceros; muchas empresas pagan proveedores (servicios, suscripciones, compras chicas) con la tarjeta de crédito de la empresa y después pagan el resumen desde el banco.

## Qué hace
1. **Maestro de tarjetas corporativas** (Tesorería): nombre, últimos dígitos (opcional), cuenta bancaria en pesos desde la que se paga el resumen, cuenta contable del pasivo (por defecto el concepto nuevo `TARJETAS_CORPORATIVAS_A_PAGAR` = 2.1.01.004 "Tarjetas corporativas a pagar"), activa.
2. **Medio de pago `TARJETA_CORPORATIVA` en la orden de pago:** solo en pesos y con una tarjeta activa. El asiento acredita el pasivo de la tarjeta en vez del banco; no genera movimiento de tesorería. Cada medio genera un **consumo** de la tarjeta (fecha de pago, importe, "OP 0001-… - proveedor").
3. **Pago del resumen:** se elige la tarjeta, los consumos pendientes que incluye el resumen, la fecha de cierre, la fecha de pago, la cuenta bancaria (por defecto la de la tarjeta, en pesos) y los cargos del resumen (intereses, comisiones, sellos) con su IVA.
   - Asiento: debe pasivo de la tarjeta (consumos), debe Gastos bancarios (cargos), debe IVA crédito fiscal (IVA de los cargos); haber banco (total).
   - Egreso de tesorería en la cuenta bancaria (origen `RESUMEN_TARJETA_CORPORATIVA`), conciliable.
   - Los consumos quedan marcados con el resumen.
4. **Anulaciones:**
   - Anular una OP pagada con tarjeta: si su consumo ya está en un resumen vigente, se bloquea ("El consumo con tarjeta corporativa de esta orden ya está en un resumen pagado"); si no, el consumo se anula.
   - Anular un resumen: contraasiento, anula el egreso (bloqueado si está conciliado) y libera los consumos.

## No hace (anti-goals / non-goals)
- Pagos en dólares con la tarjeta (el resumen en dólares queda fuera).
- Cuotas de la tarjeta corporativa: el consumo va completo al resumen que lo incluya.
- Consumos cargados a mano sin OP (gastos directos): fuera de alcance; se pagan con OP.
- Importar el resumen del banco.

## Approaches
- **A (elegida): pasivo propio por tarjeta + consumos + resumen.** Refleja la deuda real con el banco y permite conciliar el débito del resumen.
- B: tratar la tarjeta como una cuenta bancaria más. Mezcla una deuda con un activo y rompe saldos/conciliación.
- C: registrar el pago como transferencia en la fecha del resumen. Pierde el detalle de qué se pagó con la tarjeta.

## Reglas
- Validaciones: tarjeta inexistente/inactiva → "Indique una tarjeta corporativa válida"; medio en dólares → "La tarjeta corporativa solo admite pagos en pesos".
- Resumen: al menos un consumo; consumos pendientes de la misma tarjeta, con fecha ≤ fecha de cierre; fecha de pago ≥ fecha de cierre; cargos e IVA ≥ 0; mes contable y conciliación abiertos (validaciones existentes).
- Permisos: maestro y resumen `tesoreria.tarjetas`; consultas `tesoreria.ver`.
