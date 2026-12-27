# Entrega 145 — pulido (diseño corto)

**Intención:** cerrar carreras que quedaban en tesorería y ventas (pendientes §3.4/§3.5 y menores diferidos de E144).

- Anular un resumen de tarjeta corporativa o una liquidación de tarjeta mientras se vincula su movimiento bancario en la conciliación: hoy pueden entrar las dos y queda un movimiento anulado y conciliado. Se bloquean los movimientos del origen antes de mirar `vinculoId` (vincular bloquea Conciliacion → MovimientoTesoreria → LineaExtracto; anular no toma la conciliación, así que no hay ciclo).
- Aplicación automática de una NC al autorizar: el mínimo se calculaba con saldos leídos antes del bloqueo; un recibo simultáneo la hacía fallar y revertía la autorización. Se bloquean los dos movimientos de cuenta corriente y se releen antes del mínimo; si la factura ya no tiene saldo, no se aplica.
- Menores de E144: el bloqueo de la factura asociada a una NC pasa al principio de `preparar`; prueba de concurrencia de escalas por artículo.

**Enfoques:** bloquear filas con `bloquear` (elegido, igual que el resto del sistema) contra niveles de aislamiento SERIALIZABLE (reintentos en toda la app, descartado).

**No objetivos:** el tope de NC al emitir sigue leyendo el saldo antes del CAE (regla existente).
