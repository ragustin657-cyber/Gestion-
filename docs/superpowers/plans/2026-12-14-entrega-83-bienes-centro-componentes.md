# Entrega 83 — Centro de costo y componentes de bienes de uso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Centro de costo por bien (al gasto de amortización y baja) y componentes de un nivel.
**Architecture:** Campos `centroCostoId`, `bienPadreId` (relación "ComponentesBien") en `BienUso`; validaciones en `BienesService` (`validarCentro`, `validarPadre`); agrupación por centro en `AmortizacionService.generar`; bloqueo en `BajasService.validarBaja`.
**Tech Stack:** NestJS + Prisma; React + Mantine.
**Spec:** docs/superpowers/specs/2026-12-14-entrega-83-bienes-centro-componentes-design.md

## Global Constraints
- Mensajes exactos del spec. Migración `20270122090000_bienes_centro_componentes`.

## Review Focus
- Centro de otra empresa → "Centro de costo inexistente o inactivo".
- Venta del principal con componentes activos → bloqueada (validarBaja también se usa en ventas).
- Factura con varios renglones de bienes con distintos centros.
- Ciclos al vincular (A→B y B→A).
- Eliminar un principal con componentes (FK).

---
### Task 1: API
**Files:** schema + migración; `dto.ts`, `bienes.service.ts`, `amortizacion.service.ts`, `bajas.service.ts`, `comprobantes.service.ts`; helper `facturaBien({ renglon })`; test `apps/api/test/bienes-83.e2e-spec.ts`.
- [ ] RED: e2e (centro en factura/amortización/cambio/validación; centro en la baja; componentes). Expected FAIL.
- [ ] GREEN. Run nuevo + `test/bienes-*.e2e-spec.ts` → PASS. Commit.

### Task 2: Web
**Files:** `apps/web/src/bienes-uso/BienesPage.tsx`, test `apps/web/src/bienes-uso/bienes-83.test.tsx`.
- [ ] RED: alta manda centroCostoId y bienPadreId; ficha lista componentes y principal. FAIL.
- [ ] GREEN: selects "Centro de costo" y "Componente de" en alta y edición; sección "Componentes" en la ficha. PASS. Commit.
