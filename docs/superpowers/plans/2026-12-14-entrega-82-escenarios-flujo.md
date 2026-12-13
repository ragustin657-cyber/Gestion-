# Entrega 82 — Escenarios en el flujo de fondos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Escenarios guardados que modifican el flujo de fondos proyectado (demora habitual, ajustes %, sueldos, impuestos, partidas recurrentes).

**Architecture:** Funciones puras de proyección en `src/finanzas/escenarios/escenarios.ts`; `EscenariosFlujoService` (CRUD + `aplicacion(id, inicio, hasta)`); `FlujoService.partidas(escenarioId, hasta)` aplica demoras/ajustes y suma las partidas proyectadas en conceptos nuevos. Web: selector y editor en `FlujoFondosPage`.

**Tech Stack:** NestJS + Prisma + zod; React + Mantine + TanStack Query.

**Spec:** docs/superpowers/specs/2026-12-14-entrega-82-escenarios-flujo-design.md

## Global Constraints
- Ver/aplicar con `tesoreria.ver`; crear/modificar/eliminar con `tesoreria.ver` + `tesoreria.operar`.
- Ajustes entre −100 y +100; hasta 30 partidas; día 1..28; demora 0..180.
- Conceptos nuevos: otrosIngresos (ingreso); sueldos, cargasSociales, impuestos, otrosEgresos (egresos).
- Sucursal: el escenario no se aplica (`escenario: null`).

## Review Focus
- Escenario con id inexistente o no UUID → 404, no 500.
- Cliente sin historia de cobros → sin demora.
- Liquidaciones en borrador o de SAC/final no se toman.
- Posición de IIBB sin importe a pagar (todo saldo a favor) → no proyecta.
- Partida con vigencia fuera del rango → no aparece.

---

### Task 1: Funciones de proyección
**Files:** Create `apps/api/src/finanzas/escenarios/escenarios.ts`, `escenarios.spec.ts`.
**Produces:** `fechaConDemora(vto, demora, inicio)`, `ajustar(importe, pct)`, `recurrentes(ps, inicio, hasta)`, `proyeccionSueldos(u, inicio, hasta)`, `proyeccionImpuestos(iva, iibb, inicio, hasta)`, type `Proyectada`.
- [ ] RED: spec unitario (demora, ajuste, recurrentes con vigencia, sueldos, impuestos). Run `npx jest --runInBand src/finanzas/escenarios` → FAIL (módulo inexistente).
- [ ] GREEN: implementar. Run → PASS. Commit.

### Task 2: Modelo, servicio, controlador y flujo
**Files:** schema `EscenarioFlujo` + migración `20270121090000_escenarios_flujo`; `modelos-empresa.ts`; `escenarios.service.ts`, `escenarios.controller.ts`; `flujo.service.ts`; `consultas.controller.ts` (escenarioId + columnas de exportación); módulo de tesorería; test `apps/api/test/finanzas-escenarios.e2e-spec.ts`.
- [ ] RED: e2e (sin escenario en cero; demora + ajustes; sueldos/impuestos/partidas; exportación; validaciones/auditoría/permisos; sucursal). Run → FAIL (404 en /tesoreria/escenarios).
- [ ] GREEN: implementar. Run e2e nuevo + `test/finanzas-flujo.e2e-spec.ts` → PASS. Commit.

### Task 3: Web
**Files:** Create `apps/web/src/tesoreria/EditorEscenario.tsx`, `escenarios-82.test.tsx`; modify `FlujoFondosPage.tsx`.
- [ ] RED: test web (columnas solo con importe; selector manda escenarioId; editor POST; sin operar no edita). Run `npx vitest run src/tesoreria/escenarios-82.test.tsx` → FAIL.
- [ ] GREEN: selector "Escenario", botones "Nuevo escenario"/"Modificar escenario", columnas condicionales, escenarioId en flujo/detalle/exportación. Run + `src/tesoreria/flujo.test.tsx` → PASS. Commit.
- [ ] e2e Playwright `e2e/escenarios-82.spec.ts`: crear escenario con una partida y verla en el flujo mensual.
