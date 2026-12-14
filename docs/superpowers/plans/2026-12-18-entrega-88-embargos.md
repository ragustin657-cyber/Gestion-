# Entrega 88 — Embargos sobre sueldos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** registrar embargos por empleado y descontarlos solos en la liquidación con el límite legal y el saldo.
**Architecture:** modelo `Embargo` + `ReciboSueldoRenglon.embargoId` + `ParametroPrevisional.salarioMinimo` + `TipoConcepto.EMBARGO`; función pura `calcularEmbargos` en `src/sueldos/embargos.ts`, aplicada en `LiquidacionesService.calcular` después de Ganancias; `EmbargosService`/controller; web en la ficha del empleado.
**Tech Stack:** NestJS, Prisma, React + Mantine.
**Spec:** docs/superpowers/specs/2026-12-18-entrega-88-embargos-design.md

## Global Constraints
- Mensajes literales de la spec. Commits con el trailer. Jest `--runInBand`.

## Review Focus
- Dos embargos comunes: el segundo solo toma lo que deja el primero.
- Saldo que se agota a mitad de mes: retiene solo el saldo; el mes siguiente no aparece.
- Reapertura/recálculo de la misma liquidación no cuenta sus propias retenciones en el saldo.
- Alimentos con importe mayor que la base: retiene la base.
- Levantado antes del período: no retiene.

### Task 1: cálculo puro
**Files:** `src/sueldos/embargos.ts` (`cupoLegal(base, smvm)`, `calcularEmbargos(base, smvm, embargos[])` → `{embargoId, importe}[]`), test `src/sueldos/embargos.spec.ts`.
Casos: base ≤ SMVM → 0; base 1,5×SMVM → 10 %; base 3×SMVM → 20 %; dos comunes; saldo menor; alimentos % y fijo; alimentos mayor que la base.

### Task 2: modelo, API y liquidación
**Files:** schema + migración; `src/sueldos/embargos.service.ts`, `embargos.controller.ts`; `liquidaciones.service.ts` (aplicar tras Ganancias); `calculo.ts` (`EMBARGO` en `validarConcepto` sin parámetros, clase DESCUENTO); parámetros previsionales con `salarioMinimo`.
**Test:** `test/sueldos-embargos-88.e2e-spec.ts` — alta y validaciones; liquidación mensual retiene con el cupo; asiento acredita la cuenta del concepto; saldo baja tras cerrar; levantar; eliminar con retenciones → error; sin SMVM → error del empleado; sin concepto → aviso.

### Task 3: web
**Files:** `EmpleadosPage.tsx` (sección Embargos), `ContribucionesPage.tsx` (SMVM), `ConceptosPage.tsx`/`comun.ts` (tipo Embargo). **Test:** `src/sueldos/embargos-88.test.tsx`.
