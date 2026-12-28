# Entrega 157 — Pulido en tanda Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolver nueve menores de pendientes §3 en una tanda.

**Architecture:** Arreglos puntuales e independientes en web (Diario, libros IVA, conciliación, liquidación) y API (fechas de comparativos, parser del F.572, seed).

**Tech Stack:** React 19 + vitest; NestJS + Jest.

**Spec:** docs/superpowers/specs/2027-02-18-entrega-157-pulido-design.md

## Global Constraints
- Textos exactos de la spec.

## Review Focus
- `unAnioAntes` con «desde» en otros meses (31/03 → 31/03): sin cambios.
- Enteros estrictos en otros campos del F.572 (año, porcentaje, mes de otros empleadores) con valores reales.
- El reset de Ganancias durante el render no entra en bucle.

---

### Task 1: Tanda de menores

**Files:**
- Modify: `apps/web/src/contabilidad/ConsultasContablesPages.tsx`, `apps/web/src/impuestos/LibrosIvaPages.tsx`, `apps/web/src/conciliacion/ConciliacionesPage.tsx`, `apps/web/src/sueldos/LiquidacionPage.tsx`, `apps/api/src/contabilidad/estados/fechas.ts`, `apps/api/src/sueldos/ganancias/f572-xml.ts`, `apps/api/src/seed/demo.ts`, `apps/api/src/seed/demo-completo.ts`, `apps/api/prisma/seed.ts`
- Test: `exportar-152.test.tsx`, `exportar-153.test.tsx`, `ConciliacionesPage.test.tsx`, `ganancias-155.test.tsx`, `fechas.spec.ts`, `f572-xml-156.spec.ts`, `demo-153.e2e-spec.ts`, `ajuste-157.e2e-spec.ts`

- [ ] Step 1: Pruebas (RED).
- [ ] Step 2: Implementar.
- [ ] Step 3: `npx jest --runInBand src/contabilidad/estados src/sueldos/ganancias test/f572 test/ganancias-f572 test/ajuste-157 test/demo-153` y vitest de las carpetas tocadas → PASS.
- [ ] Step 4: Commit.
