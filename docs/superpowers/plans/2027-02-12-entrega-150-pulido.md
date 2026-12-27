# Entrega 150 — pulido de diferidos de E143, E146 y E149 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** fecha de pago no anterior a la OP, mensaje de caja con moneda y sucursal, números con punto de miles en compras, aviso de conciliación abierta y pruebas faltantes.

**Architecture:** chequeo en `PagoService.pagarEnTx` tras validar el estado; mensaje en `tesoreria-maestros.controller`; helpers `decimalEscrito`/`milesAlSalir` en `apps/web/src/compras/formato.ts` usados por `GrillaRenglones` y `numeroAR`; texto en `ConciliacionesPage`.

**Tech Stack:** NestJS + Prisma, React + Mantine, jest, vitest.

**Spec:** docs/superpowers/specs/2027-02-12-entrega-150-pulido-design.md

## Global Constraints
- Mensajes en español; fechas dd/mm/aaaa con `fechaAR`.
- Pruebas que pagaban antes de la fecha de la OP por armado del caso pasan a crear la OP con fecha 01/11/2026.

## Review Focus
- Pago por lote con fecha anterior a alguna orden del lote.
- Comparación de fechas `@db.Date` contra la fecha de pago con hora.
- «0.125», «1.5», «-1.050» en precio; pegar «1.050,00» copiado de un informe.
- Bonificación y cantidad no deben cambiar al salir del campo.
- Texto de conciliación abierta con lista vacía o cargando.

### Task 1: todo el pulido

**Files:** `apps/api/src/pagos/ordenes/pago.service.ts`, `apps/api/src/tesoreria/maestros/tesoreria-maestros.controller.ts`, `apps/web/src/compras/formato.ts`, `apps/web/src/compras/GrillaRenglones.tsx`, `apps/web/src/conciliacion/ConciliacionesPage.tsx`; pruebas `apps/api/test/pulido-150.e2e-spec.ts`, `apps/web/src/compras/numeros-150.test.tsx`, `apps/web/src/conciliacion/ConciliacionesPage.test.tsx`.

- [ ] RED: pruebas nuevas fallan (OP 200 en vez de 400; mensaje; grilla «1.050.5»; texto ausente).
- [ ] GREEN: implementar; correr `npx jest --runInBand test/pulido-150 test/saldo-fecha-149` y las suites de pagos.
- [ ] Commit.
