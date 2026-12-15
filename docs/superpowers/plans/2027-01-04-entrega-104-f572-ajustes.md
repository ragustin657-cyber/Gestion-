# Entrega 104 — F.572 ajustes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** sección 6 del F.572 en el cálculo y el F.1359, con editor web.
**Spec:** docs/superpowers/specs/2027-01-04-entrega-104-f572-ajustes-design.md

## Global Constraints
- Importes ≥ 0, meses 1..12, CUIT hasta 13 caracteres. Sólo meses ≤ mes del cálculo.

## Review Focus
- Reintegro SGR mayor que la deducción SGR (o sin deducción SGR).
- F.572 sin `ajustes` (viejos).
- Controles del F.1359 (totales 03, 04, 05) con los nuevos campos.
- Reimportar conserva los ajustes.

### Task 1: API
- `f572-xml.ts` tipo; `f572.service.ts` zod + conservar al reimportar.
- `acumulado.ts`: `ajustes: { gravado, exento, aportes, sgrReintegro }` a mes; `brutaGravada` y `aportesTotales` los suman.
- `preparar.ts`: SGR neto; excedente → `ajustes.sgrExcedente` sumado a la bruta.
- `f1359-datos.ts`/`f1359-diseno.ts`/controles.
- Tests: `acumulado.spec`/`preparar` unit; e2e `test/ganancias-ajustes-104.e2e-spec.ts`.

### Task 2: web
- `EditorAjustes` en `GananciasPages.tsx`; test `src/sueldos/ajustes-104.test.tsx`.
