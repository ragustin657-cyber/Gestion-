# Entrega 152 — pulido: libros con período y saldo inicial de cuenta corriente

## Intención
Cerrar tres pendientes de §3: los libros que sin período devuelven toda la historia, la cuenta corriente de proveedores con «desde» sin saldo inicial y sin los pagos de documentos anteriores, y dos líneas ya resueltas.

## Objetivos
- `GET /api/contabilidad/diario?formato=xlsx|pdf` y `GET /api/compras/libro-iva` (con o sin formato) exigen `desde` y `hasta`: sin alguna → 400 «Indique las fechas desde y hasta»; desde > hasta → 400 «La fecha desde no puede ser posterior a la fecha hasta». El Libro Diario en pantalla (paginado) no cambia.
- `GET /api/compras/cuenta-corriente/:id?desde=` devuelve `saldoInicialPesos` = Σ importePesos de movimientos del proveedor anteriores a «desde» − Σ importePesosHistorico de aplicaciones de OP anteriores a «desde»; el acumulado arranca en ese saldo; las OP del período incluyen aplicaciones sobre documentos anteriores. Sin «desde» el saldo inicial es 0.
- Web: fila «Saldo inicial» en la cuenta corriente cuando es distinto de cero; el botón Excel/PDF de las consultas contables muestra el error del servidor.
- pendientes: quitar «La web ignora la marca de superadmin…» (resuelto en E36) y `updateManyAndReturn` de la línea multiempresa (ya está en la lista de operaciones).

## No objetivos
- Período obligatorio en el Diario en pantalla, Mayor o Sumas y saldos.
- Recalcular los saldos por moneda de la cuenta corriente al corte.

## Enfoques
1. Validación compartida `periodoObligatorio` exportada desde consultas de compras (elegido: una sola regla y un solo texto).
2. Validar en cada controlador con mensajes propios (descartado: duplicación).
3. Default al mes en curso en vez de 400 (descartado: un archivo de un período que el usuario no pidió es peor que un error claro).
