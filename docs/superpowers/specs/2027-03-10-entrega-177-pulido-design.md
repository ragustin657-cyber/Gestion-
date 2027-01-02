# Entrega 177 — pulido: diseño

Menores de la revisión de la E176.

## Qué cambia
- **Aviso del precio sugerido:** lleva un id fijo por motivo. Al agregar varios remitos pendientes sin cotización, se muestra un solo aviso.
- **Cotización mal escrita:** en un pedido o comprobante en moneda extranjera, con una cotización que no es un número, la web no pide el precio sugerido. Antes la API respondía «Valor inválido» y se mostraba ese aviso.
- **Redondeo del precio convertido (web):** el precio y la cotización de la orden, que vienen de la API como texto, se toman desde el texto, sin pasar por la coma flotante. Con precios grandes, el empate (…5 en el quinto decimal) redondea hacia arriba como en la API.
- **COT:** en un remito sin pedido, si no hay cotización de la moneda de la lista a la fecha del remito (es anterior a la primera), el importe usa la de hoy. Antes declaraba 0 sin avisar.

## Enfoques
- COT: se descartó rechazar el remito o dejar 0 con un aviso. La cotización disponible más cercana da un importe razonable para ARBA, y el usuario puede corregirlo en el traslado.

## Decisión
- E170: la parte facturada por encima de lo remitido no tiene costo de stock, porque no salió mercadería. Queda con costo 0.
