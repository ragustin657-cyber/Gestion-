# Entrega 141 — pulido: pruebas de anulación de órdenes de pago y cheques

**Intención:** cerrar las pruebas faltantes de §3.4 de `docs/pendientes.md` sobre anulación de órdenes de pago y rechazo de cheques.

**Alcance (solo pruebas, el comportamiento ya existe):**
- Anular una OP con su transferencia conciliada en una conciliación abierta: el movimiento queda anulado y desvinculado, la línea vuelve a PENDIENTE.
- Anular una OP con su transferencia conciliada en un período cerrado: 400 con el mensaje de reapertura; la OP sigue PAGADA.
- Endosar un cheque, anular la OP y volver a endosarlo: el rechazo valida contra la fecha del último endoso.
- Un cheque en tránsito no se puede rechazar (400, sigue EN_TRANSITO).

**Enfoques:** pruebas e2e contra la API real (elegido) frente a unitarias de `liberarOVerificar` — las e2e cubren la orquestación anulación + conciliación + cartera, que es lo que faltaba.

**Fuera de alcance:** el usuario sin alcance con cupones de dos sucursales (queda pendiente).
