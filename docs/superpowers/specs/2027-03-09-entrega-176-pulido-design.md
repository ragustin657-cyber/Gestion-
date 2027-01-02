# Entrega 176 — pulido: diseño

Pulido de los menores de las revisiones de la E175 y la E173.

## Qué cambia
- **COT:** el importe declarado de un remito sin pedido, con la lista del cliente en otra moneda, se convierte con la cotización de la fecha del remito. Antes usaba la de hoy.
- **Precio sugerido vacío:** si la API explica por qué no hay precio (400; por ejemplo, no hay cotización de la moneda de la lista a esa fecha), la web muestra un aviso amarillo «Sin precio sugerido: …». El renglón queda vacío, como antes.
- **Pruebas que faltaban (E175):**
  - comprobante en pesos con lista en USD, con fecha y sin ella;
  - fecha inválida → 400;
  - fecha anterior a la primera cotización → 400 con el motivo.
- **Lotes de compras:** la cantidad de un lote rechaza el infinito al validar, con «Número inválido».
- **E173:** el precio de la OC llevado a la moneda de la factura se redondea en la web con aritmética exacta (BigInt, mitad hacia arriba), igual que la API en decimal.

## Enfoques
- Aviso del precio: se descartó cambiar la firma de `sugerirPrecio` en la grilla (que devuelva un motivo). Una notificación desde `precioSugerido` cubre el pedido y el comprobante sin tocar la grilla.
- Redondeo: se descartó sumar una biblioteca decimal a la web. Se usa BigInt con cada número a 10 decimales.

## Decisión
- Retenciones de IVA y SUSS en dos órdenes: la retención se calcula por cada pago, como pide la norma. La diferencia de 0,01 sale del redondeo de cada pago. Queda como está.
