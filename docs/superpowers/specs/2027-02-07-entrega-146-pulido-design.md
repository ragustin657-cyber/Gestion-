# Entrega 146 — pulido (diseño corto)

**Intención:** cerrar dos carreras de pagos y tesorería (pendientes §3.4) y dos pruebas faltantes de E145.

- Dos órdenes de pago guardadas a la vez sobre el mismo comprobante podían comprometer juntas más que su saldo. `preparar` bloquea los movimientos de cuenta corriente imputados antes de calcular lo comprometido.
- Cajas (E121): cambiar la moneda o la sucursal no tomaba bloqueo y no miraba los traslados en tránsito. Ahora bloquea la caja; con un traslado ENVIADO desde o hacia la caja responde 400 «La caja tiene traslados en tránsito: no se puede cambiar la moneda|de sucursal». Al registrar un movimiento de caja, con la caja bloqueada se relee su moneda; si cambió, 409 «La caja X cambió de moneda: vuelva a cargar la operación».
- Pruebas de E145: escalas de un artículo inexistente (404) y NC con asociado inexistente (400 de siempre).

**Enfoques:** bloqueo de filas + relectura (elegido) contra validar la moneda en cada servicio que registra movimientos (muchos caminos, descartado: `registrarMovimiento` es el punto común).
