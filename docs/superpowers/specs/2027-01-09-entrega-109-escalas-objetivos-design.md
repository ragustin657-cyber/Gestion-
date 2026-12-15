# Entrega 109 — Comisiones: escalas por monto y objetivos de venta

Pendiente 47 ("escalas por monto", "objetivos de venta"). Autorización vigente: encadenar entregas sin pedir aprobación.

## Intención
Premiar el volumen vendido en el mes: (1) una escala por vendedor que suma un porcentaje adicional según cuánto vendió;
(2) un objetivo mensual por vendedor con un premio fijo si lo alcanza. Ambos entran en la liquidación mensual de comisiones
existente (E24/E107/E108) como renglones propios, con el mismo circuito (sueldos para empleados, PDF para externos, anulación).

## Definiciones
- **Ventas del mes** de un vendedor: Σ neto (gravado + no gravado + exento) × cotización de sus comprobantes AUTORIZADOS con
  fecha dentro del mes: facturas y ND suman, NC restan. Independiente del momento de comisión (cobrado o facturado) y de la base (neto o margen).
- **Escala**: `Vendedor.escalas` = lista de tramos `{ desde, porcentaje }` (desde > 0, estrictamente creciente; porcentaje 0..100).
  Se toma el tramo de mayor `desde` ≤ ventas del mes; renglón ESCALA con comisión = ventas × porcentaje / 100. Sin tramo alcanzado, nada.
- **Objetivo**: `ObjetivoVendedor { vendedorId, anio, mes, monto, premio }` (único por vendedor y mes; monto > 0, premio > 0).
  Si ventas del mes ≥ monto, renglón OBJETIVO con comisión = premio.

## Reglas
- Se calculan solo para el mes que se consulta/liquida (los meses son secuenciales; un mes salteado pierde su premio — ruling).
- Un renglón ESCALA/OBJETIVO vigente por vendedor, tipo y período (`periodo = anio*100+mes`): índice único parcial.
  Anular la liquidación los anula y vuelven a calcularse al reliquidar (con las ventas de ese momento).
- Los renglones no tienen comprobante ni aplicación (`comprobanteId` pasa a nulo); en el detalle: comprobante vacío, cobro "Escala"/"Objetivo",
  neto = ventas del mes, porcentaje = el del tramo (0 en el objetivo).
- Vendedores inactivos no generan premios.
- Escalas/objetivos se suman al total del vendedor; un vendedor solo con premio es liquidable.

## API y web
- DTO vendedor: `escalas` opcional (se conserva si no viene). Listado devuelve escalas.
- `GET /api/ventas/comisiones/objetivos?anio&mes` → objetivos del mes con ventas y si se alcanzó; `PUT /api/ventas/comisiones/objetivos`
  `{vendedorId, anio, mes, monto, premio}` (upsert, permiso venta.maestros); `DELETE /api/ventas/comisiones/objetivos/:id`.
  Modificar o borrar el objetivo de un mes ya liquidado (liquidación CONFIRMADA de ese mes): 400.
- Consulta del mes: cada vendedor suma `ventas` del mes.
- Web: editor de tramos en el formulario del vendedor; sección "Objetivos del mes" en la página de comisiones (tabla + alta/baja);
  etiquetas Escala/Objetivo en el detalle y el PDF.

## Fuera de alcance
Escalas por artículo/rubro, objetivos por cantidad o por cobranza, prorrateo de premios, escalas escalonadas (marginales).

## Approaches
1. Premios como renglones del mes en la liquidación existente (elegido: reutiliza sueldos/PDF/anulación).
2. Recalcular el porcentaje de cada comprobante a fin de mes según el tramo — descartado: el porcentaje se fija al autorizar (E107/E108) y rompería lo cobrado en meses siguientes.
3. Liquidación aparte de premios — descartado: duplica el circuito de sueldos.
