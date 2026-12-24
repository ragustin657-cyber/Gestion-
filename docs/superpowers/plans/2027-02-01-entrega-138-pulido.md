# Entrega 138 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver los menores del spec.
**Spec:** docs/superpowers/specs/2027-02-01-entrega-138-pulido-design.md

## Global Constraints
- Comisión vacía se muestra «—»; con valor «3,5 %».

## Review Focus
- `centavos` con NaN, Decimal de Prisma, exponentes; comportamiento idéntico al de E137.
- Columna de comisión con valores Decimal serializados («3.50»).
- Pausa en el borde exacto de 120 s.
- Aislamiento: la configuración de B no pisa la de A.
- Build de shared antes que API y web (dist).

### Task 1: shared + API
Tests: shared `importes.test.ts`; API `src/comun`, `src/correo/pausa.spec.ts`, `test/correo-config.e2e-spec.ts` (E138), `test/articulos`.
Run: `npx jest --runInBand src/comun src/correo test/correo-config test/articulos`

### Task 2: Web
Tests: `src/ventas/pulido-136.test.tsx` (138).
Run: `npx vitest run src/ventas src/compras src/sueldos src/articulos src/paginas`
