# Entrega 163 — pulido

Tanda de menores de `docs/pendientes.md` §3, solo pruebas (sin cambios de código de la aplicación).

1. **Intereses (cheques rechazados):** lo cobrado del cheque dentro del mes resta del saldo y lo cobrado después vuelve a sumar; un cliente sin intereses no liquida su cheque; un grupo de solo cheques sin factura común para asociar no se liquida y el error nombra al cliente; un grupo mixto (factura vencida y cheque) asocia la nota a la factura vencida más vieja del grupo.
2. **E145:** las pruebas de anular resúmenes y liquidaciones de tarjeta mientras se concilia verifican el mensaje del perdedor y el estado final del ganador; la prueba de la NC con un recibo en curso espera a que la emisión quede bloqueada en la base en vez de una espera fija.
3. **Precio sugerido en el pedido (web):** al elegir el artículo se pide el precio de la lista del cliente (en pesos, o en la moneda y cotización del pedido) y se pone en el renglón; sin precio queda vacío; sin cliente no se pide.

## Approaches
Agregar las pruebas de API a los archivos existentes y un archivo web nuevo para el pedido (no había prueba de pantalla del pedido con artículos), frente a un archivo nuevo por tema.
