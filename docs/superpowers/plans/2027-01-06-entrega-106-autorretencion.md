# Entrega 106 — autorretención — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** cargar, descontar e informar el impuesto autorretenido (RG 5683/25).
**Spec:** docs/superpowers/specs/2027-01-06-entrega-106-autorretencion-design.md

## Global Constraints
- Textos en español; Decimal con 2 decimales; F.572 viejos sin `autorretenciones` siguen funcionando.

## Review Focus
- Autorretenido mayor que el impuesto (saldo negativo a favor en la anual; la mensual no retiene ni devuelve de más).
- Meses posteriores al cálculo no cuentan.
- Control del saldo del F.1359 y datos guardados viejos sin el campo.
- Reimportar conserva las autorretenciones.
- Tope de retención de la mensual con el nuevo descuento.

### Task 1: API
Files: ganancias/{f572-xml,f572.service,acumulado,calculo,retencion.service,anual.service,f1359-datos,f1359-diseno,f1359.service,certificado-pdf}.ts.
Tests: calculo.spec (autorretenido descuenta el calculado y queda en la hoja); e2e `test/ganancias-autorretencion-106.e2e-spec.ts` (08 campo 8 y saldo; mes posterior no cuenta; mensual no retiene lo autorretenido; reimportar conserva).
Command: `npx jest --runInBand src/sueldos test/ganancias`

### Task 2: Web
Files: apps/web/src/sueldos/GananciasPages.tsx; test `src/sueldos/autorretencion-106.test.tsx`.
Command: `npx vitest run src/sueldos`
