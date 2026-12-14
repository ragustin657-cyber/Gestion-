# Entrega 101 — F.1359 informativa y rectificativas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** secuencia en todas las descargas del F.1359, informativa tipo 3 con certificados, y web.
**Spec:** docs/superpowers/specs/2026-12-31-entrega-101-f1359-informativa-design.md

## Global Constraints
- Mensajes exactos de la spec. UUID estricto `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`.
- Registro 01 sigue en 38 caracteres.

## Review Focus
- Informativa de un empleado activo (sin egreso): 02 «hasta» = fin de mes, meses correctos.
- Empleado con egreso antes del mes: «hasta» = egreso.
- Secuencia «abc», «-1», «100» → 400.
- Recibos de otro año o posteriores al mes no entran.
- Empleado de otra empresa → «Empleado inválido».

### Task 1: API
- `f1359-diseno.ts`: `DatosCabecera { cuit; periodo; tipo: 1|2|3|4; secuencia: number }`; campo Secuencia = 2 dígitos.
- `anual.service.ts`: `liquidacionDeEmpleado(..., o: { …; hasta?: Date })` → egreso del 02 = `o.hasta ?? e.fechaEgreso`.
- `f1359.service.ts`: `anual/final/distracto(…, secuencia = 0)`, `informativa(anio, mes, ids, secuencia)`, `certificadosInformativa(anio, mes, ids)`.
- `f1359.controller.ts`: `secuenciaDe(q)`, rutas nuevas.
- e2e `test/ganancias-f1359-informativa-101.e2e-spec.ts`: informativa de activo (01: período 202611, tipo 3, secuencia; 02 hasta 20261130),
  rectificativa anual con secuencia 2 (01[19..21]='02', nombre `.0002.txt`), errores, certificados PDF.

### Task 2: web
- `GananciasAnualPage.tsx`: `export function FormF1359Mensual({ mesInicial, empleados, onDescargar, onCertificados })` y campo secuencia.
- Test `src/sueldos/f1359-101.test.tsx`.
