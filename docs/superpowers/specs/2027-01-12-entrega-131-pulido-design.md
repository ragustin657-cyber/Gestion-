# Entrega 131: pulido (órdenes de pago, cajas y vendedores adicionales)

1. Orden de pago: el mensaje «supera el saldo disponible del comprobante (x)» muestra lo libre (nunca negativo), no el saldo menos lo comprometido. Hay casos unitarios con lo comprometido igual al saldo.
2. Orden de pago: editar con una versión vieja una orden que ya no es borrador da 400 «Solo se pueden modificar órdenes en borrador», no 409.
3. Arqueo: una caja desactivada que todavía tiene saldo (saldo actual, no a la fecha del arqueo) se puede arquear para dejarla en cero. Sin saldo sigue «La caja está inactiva».
4. Web: una fila de vendedores adicionales sin vendedor y con participación 0 se ignora.
5. Prueba: modificar un borrador de factura devuelve las advertencias de stock (ya andaba).
