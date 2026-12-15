# Entrega 109 — Escalas y objetivos de comisiones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Premios mensuales por volumen (escala) y por objetivo en la liquidación de comisiones.
**Architecture:** `ventasDelMes` en SQL; `premios()` en ComisionesCalculoService agrega renglones ESCALA/OBJETIVO a `pendientes()`; CRUD de objetivos; web.
**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-09-entrega-109-escalas-objetivos-design.md

## Global Constraints
- Jest con `--runInBand`. Mensajes en castellano. Montos en pesos con 2 decimales.

## Review Focus
- Ventas del mes en USD (cotización) y con NC que dejan las ventas por debajo del tramo.
- Reliquidar tras anular: los premios no se duplican ni se pierden.
- Escalas inválidas (desordenadas, desde 0, porcentaje > 100) → 400.
- Objetivo de un mes ya liquidado no se modifica.
- Vendedor inactivo con objetivo → sin premio.

### Task 1: Modelo, cálculo y API
**Files:** prisma/schema.prisma + migración; src/ventas/comisiones/{premios.ts,premios.spec.ts,calculo.service.ts,liquidaciones.service.ts,pdf-comisiones.ts,dto.ts,vendedores.service.ts,objetivos.service.ts,comisiones.controller.ts}; test/comisiones-escalas-objetivos-109.e2e-spec.ts
**Interfaces — Produces:** `tramoEscala(escalas: {desde:string;porcentaje:string}[], ventas: Decimal) => {desde, porcentaje} | null` (premios.ts); renglón tipos 'ESCALA' | 'OBJETIVO'; `RenglonComision.comprobanteId: string | null`, `periodo?: number`; endpoints de objetivos; consulta con `ventas`.
- [ ] Unit RED: `tramoEscala` elige el mayor tramo alcanzado, null por debajo del primero; `validarEscalas` rechaza desordenadas/desde ≤ 0/porcentaje fuera de 0..100.
- [ ] e2e RED: (a) escala: ventas 1000 con tramos [{500,1},{900,2}] → ESCALA comisión 20.00, neto 1000.00, porcentaje 2.00; (b) NC baja ventas a 800 → 1 % (8.00); (c) USD cotización → en pesos; (d) objetivo 900/premio 50 alcanzado → OBJETIVO 50.00, no alcanzado → nada; (e) confirmar, anular, reconfirmar → un solo ESCALA/OBJETIVO vigente; reconsulta tras confirmar no repite; (f) PUT objetivo de mes liquidado → 400; (g) vendedor inactivo → sin premio; (h) escalas inválidas → 400.
- [ ] GREEN: migración (enum + `escalas Json @default("[]")`, `ObjetivoVendedor`, `comprobanteId` nulo, `periodo Int?`, índice único parcial `(vendedorId, tipo, periodo) WHERE tipo IN ('ESCALA','OBJETIVO') AND NOT anulado`); cálculo; persistencia de `periodo`; etiquetas.
- [ ] Commit; task-done con `npx jest --runInBand src/ventas/comisiones test/comisiones`.

### Task 2: Web
**Files:** apps/web/src/ventas/ComisionesPages.tsx; apps/web/src/ventas/comisiones-109.test.tsx
- [ ] RED: editor de tramos agrega/quita filas y envía `escalas`; sección de objetivos lista ventas/objetivo/alcanzado y guarda con PUT; etiquetas ESCALA/OBJETIVO.
- [ ] GREEN; commit; task-done con `npx vitest run src/ventas`.
