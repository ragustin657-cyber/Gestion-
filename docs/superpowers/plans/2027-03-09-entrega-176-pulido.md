# Entrega 176 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** menores de la E175 y la E173.
**Spec:** docs/superpowers/specs/2027-03-09-entrega-176-pulido-design.md

## Review Focus
- Remito con pedido: el importe no cambia (usa la cotización del pedido).
- Notificación: solo con un 400 de la API; un error de red no la muestra.
- Redondeo web con precios o cotizaciones de muchos decimales, o de valor cero.
- Lotes: los valores finitos siguen redondeándose a 4 decimales.

### Task 1: todo el lote
- Tests:
  - `cot-arba` «E176: sin pedido y con la lista en dólares…»;
  - `ventas-precios` «E176: comprobante en pesos con lista en dólares…»;
  - `lotes-entradas` «E176: una cantidad de lote infinita…»;
  - web `moneda-oc-140` «E176: el redondeo…»;
  - web `pedido-precio-163` «E176: sin cotización…».
- Code:
  - `src/ventas/remitos/cot/traslado.ts`;
  - `src/compras/comprobantes/dto.ts`;
  - web `src/compras/formato.ts`;
  - web `src/ventas/precios.ts`.
- Run: `npx jest --runInBand cot-arba ventas-precios lotes-entradas compras-moneda-140` → PASS.
