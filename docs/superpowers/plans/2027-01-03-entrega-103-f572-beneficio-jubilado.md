# Entrega 103 — Beneficio jubilado Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** deducción específica J/P/R desde el F.572 sección 5 en cálculo, hoja y F.1359.
**Spec:** docs/superpowers/specs/2027-01-03-entrega-103-f572-beneficio-jubilado-design.md

## Global Constraints
- Textos exactos de la spec. Prevalece la mayor (específica vs GNI + especial), comparación estricta «mayor».

## Review Focus
- Tabla sin específica + beneficio: sin cambio y aviso.
- Específica menor que GNI + especial: no se aplica, beneficio 1.
- Hojas y F.1359 viejos sin `especifica`/`beneficio`.
- Modo mensual usa la específica acumulada al mes.

### Task 1: API
- Prisma `TablaGanancias.deduccionEspecifica Decimal @default(0)`; dto opcional; tablas.service; `IMPORTES`; `TablaCalc`.
- `DatosF572.beneficios?`; zod `beneficios: z.object({ jubilado: z.boolean() }).default({ jubilado: false })`.
- `calculo.ts`: `DatosGanancias.jubilado?: boolean`; `personales.especifica`; regla.
- `preparar.ts` devuelve `jubilado`; retencion/anual lo pasan.
- `f1359-datos.ts`: `beneficio`, `r06.especifica`; diseño 02 y 06; controlar; hoja-pdf.
- Tests: calculo.spec (3 casos), tablas e2e acepta el campo, e2e `test/ganancias-jubilado-103.e2e-spec.ts` (F.1359 02/06).

### Task 2: web
- Tabla: campo; F.572: casilla; hoja: renglón. Test `src/sueldos/jubilado-103.test.tsx`.
