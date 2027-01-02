# Entrega 169 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** `descuenta` booleano en validación, código ARCA y datos; baja de costo por depósito sin valores negativos.
**Architecture:** `validarConcepto` y `codigoArcaPorDefecto` en sueldos; migración SQL `20270315090000_conceptos_descuenta`; `MotorStock.partesAjuste` acota la parte negativa de cada depósito.
**Tech Stack:** NestJS 11, Prisma 6, Postgres, jest.
**Spec:** docs/superpowers/specs/2027-03-02-entrega-169-pulido-design.md

## Global Constraints
- Mensajes en español; jest con `--runInBand` desde `apps/api`.

## Review Focus
- Ajustes positivos (subas de costo) sin cambios.
- Depósitos con valor negativo previo (datos inconsistentes) no reciben más baja.
- Redondeo: la suma de partes sigue siendo exactamente el importe.
- Conceptos existentes con `descuenta` no booleano: liquidan igual tras la migración.
- La web que edita parámetros de conceptos no manda `descuenta` como texto.

### Task 1: descuenta y baja por depósito

**Files:**
- Modify: `apps/api/src/sueldos/calculo.ts`, `apps/api/src/sueldos/lsd-conceptos.ts`, `apps/api/src/stock/motor.ts`, `apps/api/src/sueldos/liquidaciones.service.ts`
- Create: `apps/api/prisma/migrations/20270315090000_conceptos_descuenta/migration.sql`
- Test: `src/sueldos/calculo.spec.ts`, `src/sueldos/lsd-conceptos.spec.ts`, `test/conceptos-descuenta-169.e2e-spec.ts`, `test/costo-deposito-169.e2e-spec.ts`

- [ ] Pruebas unitarias de `validarConcepto` y `codigoArcaPorDefecto` (RED), luego el arreglo (GREEN).
- [ ] Prueba de la migración con true, false, 'true', 1 y sin clave.
- [ ] Prueba de NC de 100 con A (10 u, $10) y B (10 u, $200): A 0, B 110 (RED: A −40); NC de 10: A 5, B 195; NC de 500: todo en 0.
- [ ] Commit.
