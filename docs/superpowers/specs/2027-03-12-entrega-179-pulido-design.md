# Entrega 179 — pulido (menores de las E165, E168 y E127)

**Por qué:** seguir cerrando los menores de §3.8 de `docs/pendientes.md`.

## Alcance
1. **Timeout de las transacciones de liquidaciones (E165, E168):** todas las transacciones de `LiquidacionesService` (crear, consultar el borrador, recalcular, novedades, cerrar, reabrir y demás) usan `timeout: 60000` en vez de los 5 s por defecto (constante `TIEMPO_SUELDOS`). Revisión: también las de egresos, licencias, vacaciones, solicitudes, pagos de sueldos y anulación de liquidaciones de comisiones, que recalculan el borrador o esperan su bloqueo. Así dos consultas del mismo borrador, o varios «Calcular» en cola, esperan el bloqueo sin que la transacción venza (antes: 500).
2. **E127 (decisión):** la moneda del comprobante aplicado en el PDF del recibo sale del comprobante; como el recibo solo aplica comprobantes de venta (cuyo movimiento tiene su misma moneda), tomarla del movimiento no cambia nada: se deja.

## Fuera de alcance
Lo demás de la E168 (reabrir justo después de leer «cerrada», lecturas extra, detección genérica del bloqueo en la prueba) y el resto de §3.
