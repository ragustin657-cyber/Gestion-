# Entrega 168 — pulido: consulta del borrador bajo un solo bloqueo y menores de la E167

## Intención
Resolver los menores diferidos de la revisión de la E167.

## Cambios
1. **Consulta de un borrador de sueldos:** el recálculo y la lectura de recibos, pagos, contribuciones y asiento corren en la misma transacción, con la liquidación bloqueada hasta el final. Un cierre que llega mientras se arma la respuesta espera; la respuesta ya no mezcla un encabezado en borrador con recibos de una liquidación cerrada. Una liquidación cerrada se consulta igual que antes, sin transacción.
2. **`guardarTokenArca`:** el ambiente se tipa como `AmbienteArca` (sin conversión de texto).
3. **Prueba del ticket de ARCA:** borra su empresa y su ticket al terminar, aunque falle.

## Fuera de alcance
- Los caminos de error que dejan pedidos sueltos en otras pruebas de bloqueo (sigue como menor).
- El timeout de 5 s de la transacción interactiva en producción (sin cambios).

## Approaches
- Bloquear toda la consulta (elegido): una sola transacción para el borrador. Es simple y deja la respuesta consistente.
- Releer el estado al final y reintentar: más código y sigue habiendo una ventana.
