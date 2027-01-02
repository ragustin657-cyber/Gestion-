# Entrega 169 — pulido: «descuenta» de vacaciones y baja de costo por depósito

## Intención
Dos menores de §3: la interpretación de `descuenta` y el valor negativo que deja una nota de crédito de compra.

## Cambios
1. **`descuenta` (conceptos de vacaciones):** solo se acepta verdadero o falso («Parámetro descuenta: debe ser verdadero o falso»). El código ARCA por defecto lo lee igual que el cálculo (`=== true`). Una migración normaliza los valores no booleanos guardados a `false`, que es como los venía liquidando el cálculo.
2. **Baja de costo con costo por depósito:** una nota de crédito de compra (o cualquier ajuste de costo negativo sin depósito) se reparte por cantidad entre los depósitos con stock, pero ninguno queda con valor negativo: lo que excede el valor de un depósito pasa, en orden, a los que todavía tienen valor. La baja ya estaba acotada al valor total del artículo (lo que sobra va al costo de lo vendido).
3. Comentario de `estadoBorrador` corregido (menor de la E168).

## Approaches
- Acotar en el reparto del motor (elegido): un solo lugar para todos los ajustes sin depósito.
- Repartir por valor en vez de por cantidad: cambia el resultado también cuando la baja entra en todos los depósitos.

## Fuera de alcance
- La migración histórica del Libro de Sueldos (ya aplicada) sigue con su cast; los datos quedan normalizados por la nueva migración.
