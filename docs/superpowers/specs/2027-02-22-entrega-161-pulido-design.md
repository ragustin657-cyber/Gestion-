# Entrega 161 — pulido

Tanda de menores de `docs/pendientes.md` §3, solo pruebas (sin cambios de código de la aplicación).

1. **E141:** la prueba de período cerrado verifica que la versión de la OP no cambia; el rechazo se acepta el mismo día del último endoso; la línea del extracto se busca por cuenta bancaria; el cheque en tránsito no genera movimientos de cuenta corriente al intentar rechazarlo.
2. **E160:** las pruebas de reabrir la anual y del SIRE regenerado se verificaron rompiendo el código (fallan). La doble condición del distracto en la anual es redundante por construcción (el aviso solo puede salir de empleados con saldo, y ese filtro ya excluye al distracto): la prueba cubre la regla, no cada línea.
3. **Monedas:** PDF y QR de una factura en euros (moneda «Euros», cotización, código ARCA 060 y cotización en el QR); con el euro deshabilitado se sigue aplicando un cobro a una factura en euros.

## Approaches
Agregar las pruebas a los archivos existentes (elegido) para reusar sus escenarios, frente a archivos nuevos con escenarios duplicados.
