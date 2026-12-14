# Entrega 100 — Alquiler 10 % Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** tipo de deducción `ALQUILER_10` (10 % sin tope) en cálculo, F.1359 (05/30), certificado y web.
**Spec:** docs/superpowers/specs/2026-12-30-entrega-100-alquiler-10-design.md

## Global Constraints
- Nombre: «Alquiler de casa habitación – 10 % (art. 85 inc. k)». Certificado: «Alquiler (10 %)».
- F.1359 registro 05 campo 30 = posiciones 419-433; largo 478 sin cambios.

## Review Focus
- `ALQUILER_10` cuenta en el total de deducciones generales del 05 y en la sujeta del 08.
- Con `ALQUILER` y `ALQUILER_10` juntos, cada uno con su cómputo.
- La base del 5 % baja con el 10 %.

### Task 1: cálculo y F.1359
- `calculo.ts`: tipo, nombre, `case 'ALQUILER_10': limitar(tipo, v.times(0.1), null)`.
- `f1359-datos.ts`: `r05.alquiler10`; `CAMPO_DEDUCCION.ALQUILER_10 = 'alquiler10'`. `f1359-diseno.ts`: CAMPOS_05[27] = 'alquiler10'.
- `certificado-pdf.ts`: renglón.
- Tests: `calculo.spec.ts` «alquiler 10 % sin tope» (3.000.000 → 300.000 junto al 40 % = 100.000; cuotas médicas 5 % de 1.260.000 = 63.000);
  e2e `ganancias-f1359` «alquiler 10 % en el campo 30» (F.572 manual con ALQUILER_10, anual, 05[419..433] = 10 % y total = suma).
- Run: `npx jest --runInBand src/sueldos/ganancias test/ganancias-f1359.e2e-spec.ts -c ...`

### Task 2: web
- `GananciasPages.tsx`: opción `['ALQUILER_10', 'Alquiler 10 % (art. 85 inc. k)']`. Test en `ganancias.test.tsx`: la opción está en el selector.
