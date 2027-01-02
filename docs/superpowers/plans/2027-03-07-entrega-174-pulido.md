# Entrega 174 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** menores de compras (4 decimales), importación de tarjetas y sueldos (reabrir).
**Spec:** docs/superpowers/specs/2027-03-07-entrega-174-pulido-design.md

## Review Focus
- Cantidad muy chica (0,00004) que redondea a 0: debe rechazarse, no guardarse en 0.
- Números de cupón con espacios o solo ceros ("000"): mismo criterio que `normal()`.
- Tarjeta con planes, cupón de 1 cuota y costo en el archivo: sigue avisando.

### Task 1: todo el lote
- Tests: `compras-moneda-140` «E174: un precio con más de 4 decimales…»; `tarjetas-contracargos-115` «E174: una tarjeta sin planes…»; `tarjetas-importacion-114` «E174: los cupones se buscan por número…»; `sueldos-asignaciones-89` «E174: reabrir…» y el borrador en «E173: la migración…».
- Code: `src/compras/comun.ts` (`a4`), `src/tesoreria/operaciones/contracargos.service.ts` (`costoFinancieroDe`), `src/tesoreria/operaciones/importacion-tarjetas.service.ts`.
- Run: `npx jest --runInBand compras-moneda-140 tarjetas sueldos-asignaciones-89` → PASS.
