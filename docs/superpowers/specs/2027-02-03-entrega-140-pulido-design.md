# Entrega 140 — pulido (diseño corto)

Menor de `docs/pendientes.md` §3.4: «Una factura en dólares puede tomar renglones de una orden de compra en pesos, y el selector muestra esos precios con «$».»

1. API, control de 3 vías: si la OC del renglón (directo desde OC o por recepción) está en otra moneda que la factura, el precio de la OC se lleva a la moneda de la factura vía pesos (precio × cotización de la OC ÷ cotización de la factura, 6 decimales) antes de comparar. La cotización de la factura se calcula antes del control (antes se calculaba después).
2. API: los pendientes de facturar de OC y de recepciones traen `monedaCodigo` y `cotizacion` de la OC.
3. Web: el selector muestra el precio con la moneda de la OC; al agregar, el precio se convierte a la moneda de la factura (4 decimales) y la etiqueta dice «(precio convertido de USD)». Si la factura es en moneda extranjera sin cotización cargada, se cierra el selector con el aviso «Cargue la cotización de la factura para convertir los precios de la orden en …».

Approaches: (a) prohibir vincular OC y factura de monedas distintas — descartado: en Argentina es habitual pactar en dólares y facturar en pesos; (b) convertir (elegido); (c) solo avisar en la web — no arregla el falso positivo del control de precio.
