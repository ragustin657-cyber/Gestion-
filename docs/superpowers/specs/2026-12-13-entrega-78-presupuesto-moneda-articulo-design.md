# Entrega 78 — Presupuesto en moneda de hoy y por artículo o cliente (diseño)

Segunda mitad del pendiente 35. Decisiones mías, según el ritmo acordado.

## 1. Moneda de hoy

- `GET /presupuestos/:id/comparacion?moneda=hoy`: presupuesto y real de cada mes se reexpresan a la moneda del último índice publicado hasta el mes `hasta` (misma regla que los informes de la E21: `coeficientes` de `informes/calculo.ts`; los meses posteriores al último índice quedan con coeficiente 1).
- Si falta un índice anterior a la base: 400 "Faltan los índices de: MM/AAAA, …".
- La respuesta agrega `moneda: 'NOMINAL' | 'HOY'` e `indiceBase: 'AAAA-MM' | null`. La exportación respeta el parámetro.
- Lo mismo vale para la comparación de ventas (punto 2).

## 2. Presupuesto de ventas por artículo o cliente

- Modelo `PresupuestoVenta { presupuestoId (cascade), articuloId?, terceroId?, anio, mes, importe ≥ 0 }`: exactamente uno de artículo o cliente. Es neto de IVA en pesos, como el real.
- `PUT /presupuestos/:id/ventas { articuloId | terceroId, importes? {AAAA-MM: n}, total? }`: reemplaza la línea; con `total` se reparte en partes iguales entre los meses del ejercicio (`repartir`). Solo en borrador (mismo control que las líneas). Artículo o cliente inexistente: 400. Ambos o ninguno: 400 "Indique un artículo o un cliente".
- `DELETE /presupuestos/:id/ventas?articuloId|terceroId`.
- `GET /presupuestos/:id/ventas?por=articulo|cliente&desde&hasta&moneda` → filas `{ id, nombre, presupuesto, real, desvio, desvioPct, sinPresupuesto }` y totales. El real sale de `renglonesVendidos` (comprobantes autorizados, NC en negativo, en pesos). Ventas sin artículo: fila "Sin artículo". Por defecto `por=articulo`, rango como la comparación.
- Copiar un presupuesto copia también sus líneas de ventas.
- Permisos: ver `presupuesto.ver`; editar `presupuesto.editar`.

## Web

- Comparación: casilla "En moneda de hoy" (muestra el mes base).
- Página nueva "Presupuesto de ventas" (`/informes/presupuesto-ventas`): presupuesto, por artículo o cliente, rango, moneda; tabla presupuesto contra real; agregar o cambiar una línea con total anual (solo en borrador) y quitarla.

## Pruebas

API: moneda de hoy con índices (coeficientes) y con índice faltante; líneas de ventas por artículo y por cliente, validaciones, bloqueo fuera de borrador; comparación de ventas con una factura y una NC; copia. Web: comparación de ventas y casilla de moneda. E2E: abrir la página.
