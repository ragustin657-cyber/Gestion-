# Entrega 128: pulido (conciliación, tarjetas, hoja de Ganancias y pedidos)

1. Sugerencias de conciliación: la referencia solo empareja dentro de 31 días (o de la tolerancia si es mayor). Fuera de esa ventana, sin coincidencia de fecha, no hay sugerencia exacta.
2. Liquidación de tarjetas: al destildar todos los cupones se quita la propuesta de costo financiero, salvo que el usuario la haya cambiado.
3. Hoja de Ganancias (web y PDF): fila «Impuesto determinado del mes». El PDF suma pagos a cuenta y autorretenido, como la web.
4. Cálculo de Ganancias: aviso cuando la devolución quedó limitada, por lo retenido por la empresa o por lo autorretenido.
5. Pedido sin depósito (ni en el pedido ni en ningún punto de venta), con artículos que controlan stock: al confirmar avisa «El pedido no tiene depósito: no se controló el stock».
6. Pendientes: se quitan los ítems ya resueltos (importación CSV de presupuestos, medio centavo de intereses).

Ruling: `"1.234"` entre comillas en un CSV separado por coma sigue leyéndose con punto decimal. Es ambiguo: las comillas no indican formato argentino.
