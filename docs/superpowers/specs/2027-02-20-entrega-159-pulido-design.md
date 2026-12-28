# Entrega 159: pulido (errores de exportar y conciliación, F.572 sin número, cotización y pruebas)

**Intención:** otra tanda de menores de `docs/pendientes.md` §3.

**Alcance:**
1. E157: el error de exportar (Diario/Mayor y libros IVA) se guarda junto con los filtros con que se pidió y solo se muestra mientras esos filtros siguen vigentes; una descarga que falla después de cambiarlos no ensucia la pantalla nueva.
2. E157: si la lista de conciliaciones no carga, un solo mensaje junto al botón, con el detalle del servidor (sin alerta repetida).
3. E156: un F.572 sin número confirmado sobre uno corregido conserva el número cargado (para el orden) pero se informa «presentación sin número»; la marca se guarda en los datos, sobrevive a la corrección a mano y la borra una presentación numerada. La vista (`GET`) expone `sinNumero` y no la marca interna.
4. E158: una cotización que no se puede leer («1.125.5») muestra «Cotización inválida…»; una devolución con precio editado dice «(precio editado)».
5. E142: el efecto de recálculo depende solo de la moneda y la cotización.
6. E153: prueba de la cuenta corriente con un pago posterior a «hasta».

**No objetivos:** sin migraciones (la marca va en el JSON de datos).

**Enfoques:** para el error de exportar, guardar la clave de filtros con el error (elegido) en vez de cancelar la descarga en curso; para el F.572, una marca en el JSON (elegido) en vez de una columna nueva.
