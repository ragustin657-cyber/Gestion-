# Entrega 171: pulido (menores de la E170)

- **Índice:** `@@index([remitoRenglonId])` en `ComprobanteVentaRenglon` (migración `20270316090000_renglon_venta_remito_idx`); lo usan el informe de ventas y el armado de lotes.
- **Prueba:** el informe de un período que tiene solo la segunda de tres partes (3,33 + 3,34 + 3,33) da 3,34: las partes anteriores al período cuentan para el acumulado.
- **Fuera de alcance:** la regularización de salidas por remito (§3.5) queda pendiente: la última salida toma el valor exacto del saldo y no se encontró un caso que la genere.
