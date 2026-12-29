# Entrega 167 — pulido (borrador de sueldos consultado durante un cierre, ticket de ARCA, robustez de pruebas)

**Intención:** que la consulta de una liquidación en borrador responda lo que encontró al conseguir su bloqueo, y cerrar minors de pruebas de E166.

**Alcance:**
- §3.1: el GET de una liquidación en borrador que esperó el bloqueo devuelve la liquidación releída bajo el bloqueo: si se cerró mientras esperaba, la muestra cerrada (sin recalcular); si se borró, 404 «Liquidación inexistente» (antes «Registro no encontrado»).
- §3.4 WSAA: el guardado del ticket se extrae a `guardarTokenArca` y se prueba con 10 guardados simultáneos con el cliente filtrado por empresa de la app (`extender` exportado). El upsert ya era seguro (no se reproduce); queda como prueba de regresión.
- E166: la prueba del contracargo liquidado afirma «LIQUIDADO»; la prueba del helper espera a todos los titulares y libera al primero si falla el segundo; `enEspera()` marca como manejados los pedidos que esperan un bloqueo.

**Fuera de alcance:** «ya posee un TA válido» (limitación de ARCA: se libera al vencer; ya hay mensaje claro).

**Approaches:** devolver la liquidación releída desde `estadoBorrador` (elegido) vs. releer en `obtener` después (otra consulta, misma garantía) vs. bloquear en `obtener` (alarga el bloqueo a toda la consulta).
