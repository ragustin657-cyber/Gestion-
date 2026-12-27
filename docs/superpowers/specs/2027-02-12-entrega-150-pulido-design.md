# Entrega 150 — pulido de diferidos de E143, E146 y E149

**Intención:** cerrar menores diferidos que pueden confundir o dejar datos incoherentes.

1. **Fecha de pago de una OP (E149):** pagar con fecha anterior a la de la orden se rechaza con «La fecha de pago no puede ser anterior a la de la orden (dd/mm/aaaa)». Vale para el pago individual y por lote (`pagarEnTx`).
2. **Mensaje de caja (E146):** con traslados en tránsito, pedir cambio de moneda y de sucursal a la vez dice «no se puede cambiar la moneda ni la sucursal».
3. **Números en la grilla de renglones (E143):** con coma, los puntos son de miles mientras se escribe («1.050,5» → 1050,5). Sin coma, el punto sigue siendo decimal al escribir; al salir del campo **precio**, «1.050» o «1.234.567» (grupos de tres, primer dígito no cero) se toma como miles. La cantidad no aplica esa regla (kilos con tres decimales son comunes). `numeroAR` (cabecera de la factura, cotización) aplica las dos reglas.
4. **Conciliación (E149):** con una conciliación abierta, un texto explica que hay que cerrarla para empezar otra.
5. **Pruebas faltantes (E149):** la rendición rechazada por saldo se aprueba tras corregir la fecha; la lista cargando deja el botón deshabilitado.

**Enfoques:** regla de miles siempre (rompe «1.125» kg) vs. solo con coma (deja «1.050» como 1,05) vs. coma en vivo + miles al salir solo en importes (elegido).

**No-objetivos:** otros campos numéricos fuera de compras.
