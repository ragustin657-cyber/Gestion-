# Entrega 164 — pulido

Tanda de menores de `docs/pendientes.md` §3, solo pruebas (sin cambios de código de la aplicación).

1. **E139:** prueba de punta a punta del informe de conciliación con líneas del banco pendientes (un crédito y un débito), créditos y débitos registrados no conciliados: cada uno en su sección, sin signo, y las secciones cuadran con los libros. La prueba unitaria usa débitos registrados positivos, como los manda el servicio.
2. **E140:** OC en dólares facturada en pesos (el precio de la OC se lleva a pesos con la cotización de la orden); factura en dólares desde la recepción de una OC en pesos; factura en dólares sin cotización (se usa la de la tabla a la fecha de emisión).
3. **E142:** la prueba de tres PUT simultáneos del saldo inicial de vacaciones es determinística: con el empleado bloqueado, los tres pedidos tienen que quedar esperando su bloqueo antes de liberarlo.
4. **E146:** determinístico: un cobro que espera el bloqueo de la caja mientras cambia su moneda toma la moneda nueva; un movimiento cargado en otra moneda que la caja releída da 409 y no se registra.

## Approaches
Agregar las pruebas a los archivos existentes (elegido). Para el 409 se usa la función de registro directamente: los servicios bloquean la caja antes de leer su moneda, así que por HTTP ese camino no se alcanza (es una red de seguridad).
