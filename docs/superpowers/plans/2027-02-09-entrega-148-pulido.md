# Entrega 148 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** períodos de conciliación de una cuenta sin huecos entre sí.

**Architecture:** control en `ConciliacionesService.crear` contra la última cerrada; la web propone el `desde`.

**Tech Stack:** NestJS, Prisma, Jest, React + vitest.

**Spec:** docs/superpowers/specs/2027-02-09-entrega-148-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.

## Review Focus
- Fechas `@db.Date` y la suma de un día (zona horaria, cambio de horario).
- Reapertura de una conciliación anterior a la última cerrada y luego alta de una nueva.
- Conciliaciones creadas antes de esta entrega con huecos: la siguiente alta igual exige el día siguiente de la última.
- Web: lista con abiertas y cerradas mezcladas; orden por `hasta`.
- Alta con `desde` correcto pero `hasta` anterior a `desde`.

---

### Task 1: API y web
**Files:** `apps/api/src/conciliacion/conciliaciones.service.ts`, `apps/web/src/conciliacion/ConciliacionesPage.tsx`; tests `apps/api/test/conciliacion-periodos-148.e2e-spec.ts`, `apps/web/src/conciliacion/ConciliacionesPage.test.tsx`.
- [ ] RED: período con hueco → 201; «Desde» vacío tras una cerrada. GREEN tras el cambio.
- [ ] Run: `npx jest --runInBand test/conciliacion test/conciliacion-periodos-148` — Expected: PASS.
