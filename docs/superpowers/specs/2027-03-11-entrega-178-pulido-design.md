# Entrega 178 — pulido (menores de la E177, E146 y E159, y una prueba intermitente)

**Por qué:** seguir cerrando los menores de §3.8 de `docs/pendientes.md`.

## Alcance
1. **Precio convertido de compras exacto (E177):** `productoCociente4` arma el texto del resultado desde el entero exacto, sin pasar por `Number`, así un resultado de más de ~9e11 conserva todos sus dígitos. Negativos y ceros se escriben igual que antes.
2. **Cotización mal escrita marcada (E177):** en el pedido y en el comprobante de venta, el campo Cotización muestra «Número inválido» cuando lo escrito no es un número; el precio sugerido sigue sin pedirse (helper compartido `cotizacionInvalida`).
3. **COT sin consultas repetidas (E177):** al calcular el importe declarado, si a la fecha del remito falta la cotización y la de hoy sí sirve, los renglones siguientes van directo a la de hoy.
4. **Prueba intermitente de contabilidad:** «reabrir el ejercicio mientras se cierra el primer mes del siguiente» fallaba cuando la reapertura ganaba: reabrir y después cerrar enero es un orden válido. La prueba ahora controla lo que importa: que enero cerrado tenga numerados los mismos asientos que dice su cierre (ninguno borrado después).
5. **E146:** ingreso con efectivo y cambio de sucursal a la vez: ya lo resolvió la revisión de la E146 (los dos bloquean la caja antes de leerla). Se agrega la prueba de regresión y se quita el menor.
6. **E159 (decisión):** un F.572 importado sin número antes de la E159 no guarda rastro de que no tenía número: no se puede corregir con los datos; se deja así.

## Fuera de alcance
El resto de §3.
