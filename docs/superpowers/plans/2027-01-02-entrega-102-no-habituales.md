# Entrega 102 — No habituales Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** marca de concepto no habitual, prorrateo en la retención mensual, F.1359 03 campo 4.
**Spec:** docs/superpowers/specs/2027-01-02-entrega-102-no-habituales-design.md

## Global Constraints
- Umbral: NH > 20 % de la bruta habitual del mes de pago (estricto). Imputado: NH × (k − m + 1)/(13 − m), 2 decimales.
- Etiqueta web: «No habitual (Ganancias: se prorratea)». Mensaje: «Un descuento no puede ser no habitual» no hace falta: se fuerza false.

## Review Focus
- Mes 12: todo imputado. Pago en diciembre: entero.
- Recibo en cálculo (incluirRecibo) cuenta en su mes.
- Concepto exento marcado también no habitual: va a exento (exento gana).
- F.1359 viejo sin el campo: controles y certificado no se rompen.

### Task 1: API
- Prisma `Concepto.noHabitualGanancias Boolean @default(false)` + migración; dto y maestros (descuento → false).
- `acumulado.ts`: `noHabituales: Dec`, `porMes: Record<number, { habitual: Dec; noHabitual: Dec }>`; `diferidoNoHabitual(a, mes): Dec`; `brutaGravada` incluye no habituales.
- `retencion.service.ts`: mensual usa `brutaGravada(a).minus(diferido)` y aviso.
- `f1359-datos.ts`: `r03.noHabituales`; diseño 03 campo 4; `controlar` y certificado.
- Tests: `acumulado.spec.ts` (diferido), e2e `test/ganancias-no-habituales-102.e2e-spec.ts`.

### Task 2: web
- `ConceptosPage.tsx`: casilla; test.
