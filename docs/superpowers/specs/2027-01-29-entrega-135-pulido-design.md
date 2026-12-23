# Entrega 135: pulido (CSV con comillas, monedas, vendedor de pedidos y mensajes)

Menores de `docs/pendientes.md` que se cierran:

1. **CSV separado por coma con `"1.234"` entre comillas se lee como 1,234** (§3.1). `filasCsv` marca qué campos vinieron entre comillas; con coma como separador, un campo entre comillas se lee en formato argentino (`"1.234"` = 1234, `"1.234,50"` = 1234,50). Vale para presupuestos, básicos de sueldos, listas de precios e índices.
2. **El 400 de validación interna no incluye la ruta del campo** (§3.4): la nota de intereses valida como el pipe de la API, en castellano y con la ruta (`renglones.0.cantidad: Valor inválido`) y los `campos`.
3. **Una moneda sin código de ARCA da 500** (§3.8): emitir, el QR y el Libro IVA Digital responden 400 «La moneda X no tiene código de ARCA…».
4. **Una factura con renglones de pedidos de distinto vendedor toma uno cualquiera** (§3.5): manda el pedido del primer renglón que viene de un pedido (directo o por remito con pedido).
5. **Al facturar desde un pedido la web propone el vendedor del cliente y el servidor el del pedido** (§3.8): pendientes de facturar devuelve `vendedorPedido`, y la web propone el mismo que el servidor.
6. **Menores de la 134**: la auditoría acepta fecha y hora con espacio como hora argentina; una participación negativa o con texto dice «tiene que ser mayor que 0».

Fuera: la factura en dólares que toma renglones de una OC en pesos sigue permitida (facturar en pesos una OC en dólares es habitual); la prueba de la leyenda en «Comprobante asociado» sigue pendiente (pide renderizar la pantalla completa).
