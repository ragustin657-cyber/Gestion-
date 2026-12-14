# Entrega 86 — Bienes de uso en moneda extranjera (diseño)

Último punto del pendiente 38.

## Intención
Hay bienes que se compran en dólares (o en otra moneda). Contablemente un bien de uso es una partida no monetaria: se registra en pesos a la cotización de la compra y no genera diferencia de cambio. Lo que falta es **conservar y mostrar el valor en la moneda de origen** y la cotización usada, para controlarlo contra la factura, para la gestión (cuánto vale en dólares lo que se compró) y para declaraciones donde se pide el costo en moneda de origen.

## Enfoque elegido
Datos informativos en el bien: `monedaCodigo` (null = pesos), `valorMonedaOrigen`, `cotizacion`. Sin efecto en asientos, amortización, ajuste por inflación ni planilla.
- Alta por factura en moneda extranjera: se completan solos con la moneda y la cotización de la factura y el importe del renglón en esa moneda.
- Alta manual: opcionales; si se indica la moneda se exigen importe y cotización, y el valor de origen en pesos tiene que coincidir con importe × cotización (redondeado a centavos): 'El valor de origen no coincide con el importe en moneda extranjera por la cotización'.
- Moneda tiene que existir en el maestro de monedas y no ser ARS: 'Moneda inexistente'.
- Ficha: "Valor en moneda de origen: USD 1.000,00 (cotización 1.200,00)". Listado: columna "Moneda" con el código cuando no es pesos.
- Las mejoras y revalúos siguen en pesos.

Alternativas descartadas: reexpresar el bien en pesos a la cotización de cierre (contrario a la norma para no monetarias); llevar la amortización en moneda extranjera (no se usa en la contabilidad local).

## Fuera de alcance
Informe de valuación a cotización actual; modificar moneda en bienes por factura (se toma de la factura).
