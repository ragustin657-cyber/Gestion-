# Entrega 136 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver los menores del spec.
**Spec:** docs/superpowers/specs/2027-01-30-entrega-136-pulido-design.md

## Global Constraints
- Negativos «-$ 1.234,56»; cero «$ 0,00».

## Review Focus
- Un importe que redondea a cero negativo (-0,001) no debe mostrar «-$ 0,00».
- Valores Decimal de Prisma pasados a `pesosAR` (toString).
- `filasCsv` con comillas escapadas ("") y «;» dentro de ellas.
- Propuesto inactivo con vendedores adicionales cargados en la web.
- FCE con código de moneda desconocido.

### Task 1: API y shared
Tests: `src/comun/importe.spec.ts`, `src/comun/csv-comillas.spec.ts` (E136), `test/comisiones-asignacion.e2e-spec.ts` (E136), shared `codigos-arca.test.ts`.
Run: `npx jest --runInBand src/comun test/comisiones-asignacion test/comisiones-varios src/sueldos/ganancias`

### Task 2: Web
Tests: `src/ventas/pulido-136.test.tsx`.
Run: `npx vitest run src/ventas src/sueldos`
