# Entrega 158: pulido (devoluciones en moneda extranjera, cotización, formato de tarjetas y pruebas)

**Intención:** cerrar otra tanda de menores de `docs/pendientes.md` §3.

**Alcance:**
1. E142: los renglones de devolución al proveedor de la nota de crédito se reconvierten al cambiar la moneda o la cotización, como los demás renglones con precio de origen (`precioOrigen` en pesos, cotización 1). Un precio editado a mano no se pisa.
2. E150: una cotización escrita con punto de miles («1.125») muestra debajo el valor que se toma («Se toma 1.125,00»).
3. E127: el formato de liquidación de tarjetas se inicializa una sola vez por tarjeta abierta; los modelos de procesadora que llegan tarde no pisan lo editado. Al cerrar y reabrir se vuelve al formato guardado.
4. Pruebas que faltaban: fila «Anticipo» sin `op.ver` (E153), Ganancias en cero sin renglón y con la hoja en cero (E127), empresa administrada solo por superadmin y reactivación de un usuario (E123).

**No objetivos:** cambios de reglas de negocio en el API.

**Enfoques:** reusar `reconvertir`/`precioOrigen` (elegido) en lugar de un efecto propio para devoluciones; para el formato, una marca de «inicializada» por tarjeta (elegido) en lugar de deshabilitar el formulario hasta que lleguen los modelos.
