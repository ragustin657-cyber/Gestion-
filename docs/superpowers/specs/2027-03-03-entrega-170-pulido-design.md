# Entrega 170: pulido (costo de remito en partes, descuenta nulo)

- **Costo de un remito facturado en partes (§3.5):** en el informe de ventas, cada factura de un renglón de remito toma la diferencia entre el costo acumulado después y antes de ella (orden: fecha, alta, id), y la que completa la cantidad toma el resto exacto. La suma de las partes es el costo de salida del remito. Las NC por devolución siguen proporcionales.
- **`descuenta: null` (E169):** vale como no (el cálculo ya lo lee como `=== true`).
- **Pendientes ya resueltos:** recepción facturada en partes (pulido2 §9) e importes de la factura B (`importesConIva`) se sacan de §3.
