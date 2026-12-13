# Informes en dólares Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** informes de gestión en dólares con la cotización de cada fecha.
**Architecture:** módulo `src/informes/dolares.ts` que carga las cotizaciones USD hasta una fecha y convierte renglones y saldos; `InformesService` lo aplica según `q.moneda`.
**Tech Stack:** NestJS, Prisma, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-13-entrega-79-informes-en-dolares-design.md

## Global Constraints
- Mensajes exactos del spec. Jest solo `--runInBand`.

## Review Focus
- Fecha anterior a la primera cotización → 400 con esa fecha, no 500 ni pesos.
- Antigüedad en dólares con filas negativas (a favor) → divide con signo.
- Rotación: stock inicial usa la cotización del día anterior al desde.
- Tablero en dólares no muestra tarjeta de presupuesto.
- Exportación en dólares rotula el subtítulo.

### Task 1: API
**Files:** Create `apps/api/src/informes/dolares.ts`; Modify `informes.service.ts`, `informes.controller.ts`; Test `apps/api/test/informes-dolares.e2e-spec.ts`.
**Produces:** `cotizacionesUsd(tx, hasta: Date): Promise<(fecha: Date) => Dec>`, `renglonesEnDolares(rs, cot)`, `dividirImportes<T>(obj: T, k: Dec, campos)`.
- [ ] Tests: ventas en USD con dos cotizaciones (renglones de fechas distintas); antigüedad al corte; rotación; tablero sin presupuesto; 400 sin cotización; 400 con reexpresar; export xlsx subtítulo.
- [ ] RED, implementar, GREEN, commit.

### Task 2: Web
**Files:** Modify `apps/web/src/informes/{InformesPages.tsx,TableroPage.tsx,comun.ts}`; Test `apps/web/src/informes/informes-79.test.tsx`; e2e opcional no.
- [ ] Test: casilla "En dólares" agrega `moneda=USD`, desmarca "En moneda de hoy"; tarjeta del tablero lleva `moneda=USD`; antigüedad y rotación con casilla.
- [ ] RED, implementar, GREEN, commit.
