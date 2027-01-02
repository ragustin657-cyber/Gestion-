# Entrega 177 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** menores de la revisión de la E176.
**Spec:** docs/superpowers/specs/2027-03-10-entrega-177-pulido-design.md

## Review Focus
- Precios o cotizaciones con más de 10 decimales, con signo o con espacios.
- Una cotización vacía (usa la del día) sigue pidiendo el precio.
- COT: la segunda consulta corre dentro de la misma transacción después de un error de la aplicación (no de la base).

### Task 1: todo el lote
- Tests:
  - web `moneda-oc-140` «E177…»;
  - web `pedido-precio-163` «E177…»;
  - web `precio-aviso-177`;
  - `cot-arba` «E177…».
- Code:
  - web `src/compras/formato.ts`;
  - web `src/ventas/precios.ts`;
  - `src/ventas/remitos/cot/traslado.ts`.
- Run: `npx jest --runInBand cot-arba` → PASS.
