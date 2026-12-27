# Entrega 149 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar los menores diferidos de E147 y E148.

**Architecture:** índice + migración; ajuste del control de períodos; botón deshabilitado en la web; pruebas.

**Tech Stack:** NestJS, Prisma, Jest, React + vitest.

**Spec:** docs/superpowers/specs/2027-02-10-entrega-149-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano. Migraciones con `prisma migrate diff` sin diferencias.

## Review Focus
- Migración: nombre del índice igual al que genera Prisma.
- Quitar el control «posterior a la última»: un período que contiene a la última cerrada (superposición) sigue respondiendo el mensaje de superposición.
- Web: el botón deshabilitado sin explicación cuando hay una abierta; error de la consulta de la lista.
- Las pruebas de E149 fallan con el control de hoy (mutación).
- Pago de OP con fechaPago anterior a la cotización de la orden.

---

### Task 1: API y web
**Files:** `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20270310090000_movimientos_caja_indice/migration.sql`, `apps/api/src/tesoreria/operaciones/tesoreria-comun.ts`, `apps/api/src/conciliacion/conciliaciones.service.ts`, `apps/web/src/conciliacion/ConciliacionesPage.tsx`; tests `apps/api/test/{saldo-fecha-149,conciliacion-periodos-148}.e2e-spec.ts`, `apps/web/src/conciliacion/ConciliacionesPage.test.tsx`.
- [ ] RED: mensaje genérico para un período anterior; botón habilitado con una abierta. Pruebas de saldo: fallan con mutación al control de hoy. GREEN tras los cambios.
- [ ] Run: `npx jest --runInBand test/saldo-fecha-149 test/conciliacion-periodos-148` — Expected: PASS.
