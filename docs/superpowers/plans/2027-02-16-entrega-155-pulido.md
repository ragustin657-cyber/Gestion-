# Entrega 155 — Pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar el cálculo de Ganancias al cambiar de liquidación y resolver menores de E154 del F.572.

**Architecture:** Hook `useVerGanancias` en la página de liquidación; guardas en el servicio y el parser del F.572.

**Tech Stack:** React 19 + vitest; NestJS + Jest.

**Spec:** docs/superpowers/specs/2027-02-16-entrega-155-pulido-design.md

## Global Constraints
- Textos: «sin nombre», «sin CUIT».

## Review Focus
- Al cambiar de liquidación el empleado elegido se mantiene; solo se cierra Ganancias.
- XML sin número contra una presentación IMPORTADA sin corrección: sigue «ya importada».
- Mismo número sobre corrección manual: pendiente sin confirmar.

---

### Task 1: Ganancias abierto y menores del F.572

**Files:**
- Modify: `apps/web/src/sueldos/LiquidacionPage.tsx`, `apps/api/src/sueldos/ganancias/f572-xml.ts`, `apps/api/src/sueldos/ganancias/f572.service.ts`
- Test: `apps/web/src/sueldos/ganancias-155.test.tsx`, `apps/api/src/sueldos/ganancias/f572-xml-155.spec.ts`, `apps/api/test/f572-155.e2e-spec.ts`

- [ ] Step 1: Pruebas (RED).
- [ ] Step 2: Implementar.
- [ ] Step 3: `npx jest --runInBand src/sueldos/ganancias test/f572 test/ganancias-f572` y `npx vitest run src/sueldos` → PASS.
- [ ] Step 4: Commit.
