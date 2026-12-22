# Entrega 129: pulido (órdenes de pago y pruebas de tesorería)

1. Edición de una orden de pago en borrador: el cuerpo admite `version` (opcional, para clientes viejos). Si no coincide con la actual, 409 «El comprobante fue modificado por otro usuario». La web manda la versión leída y la actualiza con la respuesta.
2. Disponible de un comprobante al imputarlo: se compara con signo. Si lo comprometido en otras órdenes ya iguala o supera el saldo, no queda nada disponible.
3. Pruebas:
   - vincular una línea o un movimiento de otra cuenta bancaria;
   - tolerancia de conciliación mayor que 31 días;
   - destildar, editar y volver a tildar cupones;
   - pedido sin depósito con un artículo sin control de stock.
