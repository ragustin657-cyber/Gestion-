# Entrega 140 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver el menor del spec.
**Spec:** docs/superpowers/specs/2027-02-03-entrega-140-pulido-design.md

## Global Constraints
- Conversión vía pesos; OC en ARS usa cotización 1.

## Review Focus
- Cotización de la factura tomada de la tabla (sin cotización informada) antes del control.
- OC en USD y factura en EUR (cruzada vía pesos).
- Renglones por recepción además de OC directa.
- Factura USD sin cotización en la web: no se agregan renglones con precio sin convertir.
- El orden nuevo (cotización antes del control) no cambia mensajes ni el control de moneda habilitada.

### Task 1: API
Tests: `test/compras-moneda-140.e2e-spec.ts`, `test/compras-fc`, `test/compras-oc`, `test/compras-ir`.
Run: `npx jest --runInBand test/compras-moneda-140 test/compras-fc test/compras-oc test/compras-ir`

### Task 2: Web
Tests: `src/compras/moneda-oc-140.test.ts`.
Run: `npx vitest run src/compras`
