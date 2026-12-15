# Entrega 111 — Asiento de comisiones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Asiento de devengamiento de comisiones de externos al confirmar la liquidación, con contraasiento al anular.
**Architecture:** cuentas en el plan modelo + conceptos; `confirmar`/`anular` en LiquidacionesComisionesService usan AsientosService.
**Tech Stack:** NestJS 11, Prisma 6, React 19.
**Spec:** docs/superpowers/specs/2027-01-11-entrega-111-asiento-comisiones-design.md

## Global Constraints
- Jest con `--runInBand`. Mensajes en castellano.

## Review Focus
- Liquidación solo de empleados: sin asiento.
- Empresa sin las cuentas: confirma con aviso.
- Anular y reliquidar: contraasiento y asiento nuevo.
- Período cerrado: 400 sin dejar liquidación a medias.
- Mezcla de empleados y externos: el asiento solo por los externos.

### Task 1: API + web
**Files:** src/seed/plan-cuentas-modelo.ts; src/compras/config/conceptos.ts; prisma (asientoId); src/ventas/comisiones/liquidaciones.service.ts; test/comisiones-asiento-111.e2e-spec.ts; apps/web/src/ventas/ComisionesPages.tsx
- [ ] RED e2e: asiento 5.2.16 D / 2.1.04.003 H por el total de externos; sin cuentas → aviso y sin asiento; anular → contraasiento; listado con asiento.
- [ ] GREEN; web columna "Asiento"; commit; task-done `npx jest --runInBand test/comisiones`.
