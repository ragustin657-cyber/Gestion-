# Entrega 175 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** cotización del precio sugerido a la fecha del comprobante y menores de la E174.
**Spec:** docs/superpowers/specs/2027-03-08-entrega-175-pulido-design.md

## Review Focus
- Comprobante en pesos con una lista en USD y sin cotización indicada: usa la USD a la fecha indicada.
- Fecha inválida en la consulta: 400, no 500.
- Edición de un comprobante viejo en la web: manda su fecha, no la de hoy.

### Task 1: todo el lote
- Tests:
  - `ventas-precios` «E175: lista y comprobante en monedas extranjeras distintas…»;
  - web `pedido-precio-163` (fecha en la consulta);
  - `compras-moneda-140` «E175: un precio o una cantidad infinitos…»;
  - `tarjetas-contracargos-115` «E175: con planes…»;
  - `tarjetas-importacion-114` (cupón «000»);
  - `sueldos-asignaciones-89` (updateMany acotado).
- Code:
  - `src/ventas/precios/precios.{service,controller}.ts`;
  - `src/ventas/lotes/armado.ts`;
  - `src/compras/comun.ts`;
  - web `src/ventas/{precios.ts,PedidoVentaPage.tsx,ComprobanteVentaPage.tsx}`.
- Run: `npx jest --runInBand ventas-precios compras-moneda-140 tarjetas sueldos-asignaciones-89` → PASS.
