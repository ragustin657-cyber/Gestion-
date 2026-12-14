# Entrega 85 — Revalúo técnico Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** registrar revalúos técnicos de bienes de uso reutilizando el mecanismo de mejoras.
**Architecture:** `MejoraBienUso.tipo` (MEJORA | REVALUO); `MejorasService.crearRevaluo` calcula importe = V − residual contable y delega en la misma validación/asiento; planilla con columna `revaluos`; web con FormRevaluo.
**Tech Stack:** NestJS + Prisma, React + Mantine.
**Spec:** docs/superpowers/specs/2026-12-15-entrega-85-revaluo-tecnico-design.md

## Global Constraints
- Mensajes literales de la spec. Commits con el trailer. Jest `--runInBand`.

## Review Focus
- Revalúo negativo (V < R): asiento invertido, amortización posterior menor, planilla y baja cuadran con el Mayor.
- Revalúo sobre bien con vida agotada sin meses → error; con meses → amortiza V − valorResidual en esos meses.
- Eliminar el revalúo (último) revierte asiento y valor.
- Revalúo y mejora en el mismo bien, en orden.
- Planilla PDF con una columna más: ancho dentro de la hoja.

### Task 1: API
**Files:** schema.prisma (enum TipoMejoraBien, campo tipo default MEJORA), migración `20270124090000_revaluo_bienes`, mejoras.service.ts (extraer `registrar(tx, b, d, importe, tipo)`), mejoras.controller.ts (`POST bienes-uso/:id/revaluos`), planilla.service.ts + planilla.controller.ts (columna `revaluos` "Revalúos"), bienes.service.ts (obtener devuelve `tipo`).
**Test:** `test/bienes-revaluo-85.e2e-spec.ts`:
- 'revalúo positivo: asiento contra el saldo por revalúo y amortización del nuevo residual' — bien 1.200.000 alta 03/2026, 60 meses; generar 09 (140.000); revalúo 2026-10-15 V=1.300.000 → importe 240.000, valorTotal 1.440.000, saldo 1.2.01.002 1.440.000; generar 10 = 1.300.000/53 = 24528.30.
- 'revalúo negativo y reglas' — V=1.000.000 → importe −60.000, asiento haber rubro; V = R → 'El valor revaluado es igual al residual contable'; V < valorResidual → mensaje; baja deja 1.2.01.002 en 0.
- 'planilla: columna de revalúos que controla con el Mayor'.
- 'eliminar el revalúo revierte el asiento'.
Run: `npx jest --runInBand test/bienes-revaluo-85 test/bienes-mejoras-84 test/bienes-planilla`

### Task 2: Web
**Files:** BienesPage.tsx (botón "Revalúo técnico", FormRevaluo con "Valor revaluado", Fecha, "Meses que agrega", "Cuenta de contrapartida", botón "Guardar revalúo"; tabla "Mejoras y revalúos" con columna Tipo), PlanillaBienesPage.tsx (columna Revalúos).
**Test:** `src/bienes-uso/bienes-85.test.tsx` — POST a `/bienes-uso/b1/revaluos` con {valorRevaluado, ...}; la tabla muestra "Revalúo".
Run: `npx vitest run src/bienes-uso`
