# Tableros configurables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** que cada usuario arme sus tableros con los componentes y el orden que quiere.
**Architecture:** modelo `TableroPersonal` (por usuario y empresa, componentes en JSON); `TablerosService` (ABM e `indicadores`); la web arma el tablero según los componentes del elegido, reusando `/informes/tablero` y pidiendo `/informes/indicadores` para los nuevos.
**Tech Stack:** NestJS, Prisma, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-14-entrega-81-tableros-configurables-design.md

## Global Constraints
- Mensajes exactos del spec. Jest solo `--runInBand`. Modelo en MODELOS_DE_EMPRESA.

## Review Focus
- Un tablero de otro usuario de la misma empresa no se ve ni se edita (404).
- Disponibilidades con cuentas en dólares: se convierten a la cotización de la fecha (sin cotización → 400).
- Saldo de un rubro suma todas sus subcuentas; cuentas acreedoras en positivo.
- Sin permiso tesorería/plan de cuentas → null y "Sin permiso", no 403 de todo el tablero.
- Dos altas simultáneas no superan el máximo de 10.

### Task 1: API
**Files:** schema + migración `20270120090000_tableros_personales`; `src/informes/tableros/{tableros.service.ts,tableros.controller.ts}`; `informes.module.ts`; Test `test/informes-tableros.e2e-spec.ts`.
- [ ] Tests: alta/predeterminado único/validaciones/máximo/aislamiento entre usuarios; indicadores con permisos, rubro, dólares y sin ejercicio.
- [ ] RED, implementar, GREEN, commit.

### Task 2: Web
**Files:** `apps/web/src/informes/{EditorTablero.tsx,TableroPage.tsx,comun.ts}`; Test `apps/web/src/informes/tableros-81.test.tsx`; e2e `e2e/tableros-81.spec.ts`.
- [ ] Tests: abre el predeterminado con componentes en orden; nuevo tablero envía componentes; mover.
- [ ] RED, implementar, GREEN, commit.
