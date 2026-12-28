# Entrega 162 — pulido

Tanda de menores de `docs/pendientes.md` §3, solo pruebas (sin cambios de código de la aplicación).

1. **Cobradores y crédito:** un anticipo suelto resta de la deuda y el mensaje lo muestra como «saldo a favor»; la deuda y el comprobante en dólares cuentan en pesos a su cotización; una nota de débito común se controla contra el límite; el reintento de una emisión con número reservado no vuelve a controlar el crédito.
2. **Tarjetas:** un contracargo con fecha en un mes cerrado no deja nada y en un mes abierto se registra; un recibo posterior se aplica al débito del contracargo y lo cancela (y deshacer la aplicación lo vuelve a dejar adeudado); anular la OP y pagar un resumen con su consumo en paralelo: gana uno solo.
3. **E151:** OP con cheque diferido y transferencia del mismo importe en la misma cuenta: la OP muestra la referencia de la transferencia y el débito del cheque, su número.
4. **Ganancias y retenciones:** factura en dólares pagada a otra cotización: la base de IVA y SUSS usa la cotización de la OP y el mínimo del comprobante, la de la factura.

## Approaches
Agregar las pruebas a los archivos existentes (elegido) para reusar sus escenarios, frente a archivos nuevos con escenarios duplicados.
