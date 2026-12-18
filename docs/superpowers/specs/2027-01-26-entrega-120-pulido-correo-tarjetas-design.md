# Entrega 120 — Pulido: correo y tarjetas

Menores de `docs/pendientes.md` §3.8 (entregas 115 a 117).

## Correo
1. `PUT /correo/configuracion` sin `confirmacionLectura` o `pausaMasivoSeg` no los cambia (antes volvían al valor por defecto).
2. Una plantilla de comprobante o recibo igual a la de fábrica, o vacía, se guarda como `null`: sigue a la de fábrica si cambia.
3. El acuse de lectura (encabezado y píxel) se pide solo en correos a clientes, no en pruebas ni informes internos.
4. `/correo/enviados` sin `correo.configurar` (solo `venta.ver`): no lista pruebas ni informes, y el error se muestra genérico («No se pudo enviar el mail») sin la respuesta del servidor SMTP.

## Tarjetas y tesorería
5. Descripciones de movimientos de tesorería para rendición de fondo fijo, pago de sueldos y pago de cargas sociales (contracargo y liquidación de tarjeta ya las tenían).
6. Modificar una tarjeta o una tarjeta corporativa sin `activa` la deja como estaba (antes la reactivaba).
7. El medio de pago con tarjeta corporativa ignora `cajaId` y `cuentaBancariaId` que mande el cliente.
