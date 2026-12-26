# Entrega 144 — pulido: concurrencia en notas de crédito, escalas, márgenes y conciliación

**Intención:** cerrar carreras de §3.5 de `docs/pendientes.md` (menores de las entregas 54 a 58) y los menores diferidos de la entrega 143.

**Alcance:**
- Dos borradores de nota de crédito guardados a la vez contra la misma factura no superan juntos su saldo (uno 201, el otro 400 con el mensaje del tope).
- Dos guardados simultáneos de escalas de un rubro o artículo, o de márgenes por rubro de una lista, responden los dos 200 y queda uno de los dos juegos completo (antes 409 por el índice único o filas mezcladas).
- Conciliación: reabrir la última conciliación mientras se crea la siguiente no deja dos abiertas; cerrar mientras se importa una línea del período no deja la conciliación cerrada con líneas pendientes; dos «deshacer» simultáneos responden 200 y 400.
- Factura de proveedor: si falta la cotización después de haber convertido un precio, el precio vuelve al de la orden y la etiqueta nombra esa moneda.

**Enfoques:** bloqueo de la fila dueña (factura asociada, rubro o artículo, lista, cuenta bancaria) antes de leer (elegido, igual que el resto) frente a reintentos ante P2002 (no corrige la mezcla de filas ni el tope de NC).
