# Entrega 137 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver los menores del spec.
**Spec:** docs/superpowers/specs/2027-01-31-entrega-137-pulido-design.md

## Global Constraints
- Negativos «-$ 1.234,56»; cero «$ 0,00»; medio centavo se aleja del cero.

## Review Focus
- Valores con error de coma flotante (1,005, 2,675) redondeados a centavos.
- PDFs con importes negativos (resumen con saldo a favor, recibo).
- `importeAR` usado en columnas de PDF con Decimal de Prisma.
- La prueba de grep: falsos positivos o negativos.
- `formatoMoneda` con NaN o texto.

### Task 1: API
Tests: `src/comun/importe.spec.ts` (pulido E137), `test/comisiones-asignacion.e2e-spec.ts` (dos sentidos).
Run: `npx jest --runInBand src/comun src/sueldos test/comisiones-asignacion`

### Task 2: Web
Tests: `src/ventas/pulido-136.test.tsx` (137).
Run: `npx vitest run src/ventas src/compras src/sueldos`
