# Entrega 139 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver los menores del spec.
**Spec:** docs/superpowers/specs/2027-02-02-entrega-139-pulido-design.md

## Global Constraints
- Importes del informe de conciliación sin signo; el sentido en el título.

## Review Focus
- Líneas del banco con importe 0 o «-0.00».
- Excel: los números exportados pasan a positivos; nadie más consume `secciones`.
- Débitos con referencia nula o descripción vacía.
- Conciliación cerrada vs. abierta: mismo formato.
- La prueba web no depende del orden de las consultas.

### Task 1: API
Tests: `src/conciliacion/reporte.spec.ts`, `test/correo-config.e2e-spec.ts` (E138), `src/sueldos/ganancias`.
Run: `npx jest --runInBand src/conciliacion test/correo-config src/sueldos/ganancias`

### Task 2: Web
Tests: `src/ventas/pulido-139.test.tsx`.
Run: `npx vitest run src/ventas`
