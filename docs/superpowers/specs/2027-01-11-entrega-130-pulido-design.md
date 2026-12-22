# Entrega 130: pulido (vendedores, compras y presupuesto)

1. Vendedor que existe pero está inactivo: el error es «El vendedor X está inactivo: elija otro o deje el vendedor vacío». Si no existe, sigue siendo «Vendedor inválido».
2. Web de comprobantes de venta: una fila de vendedores adicionales con participación y sin vendedor da error al guardar, en vez de descartarse sin aviso. Las filas vacías se ignoran.
3. Comprobantes de compra: `exigirMoneda` corre dentro de la transacción.
4. Presupuesto: guardar una línea actualiza la fecha de modificación una sola vez.
