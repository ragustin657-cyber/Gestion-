# Entrega 151 — pulido de tarjetas, correo y conciliación (§3.4 / §3.8)

**Intención:** cerrar menores pendientes de tarjetas, correo programado y conciliación.

## Alcance
1. La propuesta de costo financiero (`GET /api/tesoreria/tarjetas/liquidaciones/propuesta`) respeta el alcance de sucursal: un usuario de sucursal que pide cupones de otra recibe 404 «Cupón inexistente» (igual que el contracargo).
2. Pruebas de un usuario sin alcance que liquida cupones de dos sucursales (y de que el usuario de sucursal no la ve).
3. El programador de resúmenes registra su corrida como «en curso»: «Enviar ahora» durante la corrida se rechaza con «El envío ya está en curso» y no se duplican mails.
4. Con el corte por correo caído (E127), el aviso lista también a los clientes de las tandas no intentadas, con su nombre.
5. La referencia de conciliación de una OP se toma del medio que movió esa cuenta bancaria (no de la tarjeta corporativa ni de un cheque diferido).
6. Se quita de pendientes «anular un resumen verifica la conciliación sin bloquearla» (resuelto en E145).

## Approaches
- Propuesta: filtrar en la consulta (elegido) vs. filtrar después y devolver parcial (ocultaría el error).
- Programador: reusar el mapa `enCurso` (elegido) vs. un bloqueo en base (innecesario con un solo proceso).
- Referencia OP: mapa por movimiento (elegido) vs. por OP (no distingue medios).
