# Entrega 79 — Informes de gestión en dólares (pendiente 36, parte 1)

## Por qué
La dirección mira el negocio en dólares además de en pesos y en moneda de hoy. Hoy los informes de gestión
(tablero, ventas, márgenes, antigüedad de saldos, rotación de stock) solo muestran pesos nominales o reexpresados.

## Alcance
- Parámetro `moneda=USD` en `GET /informes/{ventas,margenes,tablero,antiguedad,rotacion}` (y sus exportaciones).
- Respuesta con `moneda: 'ARS' | 'USD'`; el subtítulo del Excel/PDF agrega "En dólares".
- Web: casilla "En dólares" en tablero, ventas, márgenes, antigüedad y rotación. En ventas, márgenes y tablero es
  excluyente con "En moneda de hoy" (marcar una desmarca la otra). Las tarjetas del tablero pasan la moneda al informe.

## Reglas (decisiones mías)
- **Flujos** (ventas, costo vendido, serie mensual, tops, período anterior y año anterior): cada renglón se divide por la
  cotización del dólar de su fecha (la del día o la última anterior, como en tesorería). Así un mismo renglón vale lo mismo
  en dólares en cualquier informe.
- **Saldos a una fecha** (antigüedad, cobranzas y deuda vencidas, stock valorizado, stock inicial y final de la rotación):
  se dividen por la cotización de la fecha de corte (stock inicial: la del día anterior al desde, que es su corte).
- Redondeo a 2 decimales por renglón o por importe, como la reexpresión.
- Un saldo en cero no exige cotización.
- Sin cotización del dólar en o antes de una fecha necesaria → 400 `No hay cotización de USD para el DD/MM/AAAA`
  (la fecha más antigua que falta). No se muestran pesos con rótulo de dólares.
- `moneda=USD` con `reexpresar=true` → 400 `Elija moneda de hoy o dólares, no ambas`.
- `moneda` distinta de ARS/USD → 400 `Moneda inválida: use ARS o USD`.
- La tarjeta "Resultado contra presupuesto" del tablero no se convierte (el presupuesto es en pesos): en dólares no se muestra.

## Fuera de alcance
Estados contables en dólares, otras monedas, cotización comprador/vendedor.
