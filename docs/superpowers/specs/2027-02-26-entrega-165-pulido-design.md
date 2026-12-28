# Entrega 165 — pulido de pruebas (esperas por bloqueo, cálculo acotado, minors E163–E164)

**Intención:** que las pruebas de concurrencia y de consultas acotadas verifiquen lo que dicen, sin depender del intercalado ni de otras sesiones.

**Alcance (de pendientes §3):**
- Helper `test/helpers-bloqueos.ts`: cuenta solo las sesiones que esperan (directa o encadenadamente) el bloqueo de la transacción de la prueba (`pg_blocking_pids`), con una prueba propia. Lo usan cajas-146, ventas-nc-aplicacion-145, pulido22 (saldo inicial) y ganancias-anual.
- §3.1: los dos «Calcular» simultáneos de la anual de Ganancias quedan en cola detrás del bloqueo (fila de ConfiguracionSueldos o lock por empresa) y se verifica una sola liquidación.
- §3.7: la prueba de «cálculo acotado» verifica que la consulta de movimientos deudores no trae facturas cobradas en el mes.
- E164: cotización propia (1100) en el día de la OC; la prueba de cotización de la tabla usa una fecha contable distinta con otra cotización; título de la prueba 409 de cajas corregido.
- E163: grupo mixto con dos facturas vencidas; la prueba web «sin precio» verifica después de que la página leyó la respuesta.

**Sin cambios de código de producción.**

**Approaches:** helper con `pg_blocking_pids` recursivo (elegido) vs. filtrar `pg_stat_activity` por texto de consulta (frágil) vs. contar todas las esperas (lo actual, cuenta ajenas).
