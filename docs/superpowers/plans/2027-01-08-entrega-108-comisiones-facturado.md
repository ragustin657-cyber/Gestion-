# Entrega 108 — comisiones sobre lo facturado — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** vendedores que comisionan al facturar, con NC que descuentan.
**Spec:** docs/superpowers/specs/2027-01-08-entrega-108-comisiones-facturado-design.md

## Global Constraints
- Comprobantes anteriores siguen como COBRADO; Decimal 2 decimales.

## Review Focus
- Comprobante FACTURADO cobrado después: no debe generar renglón de cobro (doble comisión).
- NC de un comprobante COBRADO o sin vendedor; NC de FACTURADO en mes posterior.
- Moneda extranjera (× cotización del comprobante).
- Anular la liquidación y volver a liquidar; liquidaciones de meses posteriores.
- Vendedor que pasa de COBRADO a FACTURADO con facturas pendientes de cobro.

### Task 1: API
Files: prisma/schema.prisma (+migración), src/ventas/comisiones/{calculo.service,dto,vendedores.service}.ts, src/ventas/emision/emision.service.ts.
Tests: e2e `test/comisiones-facturado-108.e2e-spec.ts` (factura en el mes sin cobro; cobro posterior sin renglón; NC descuenta; USD; anular y relicar; vendedor que cambia de momento).
Command: `npx jest --runInBand src/ventas/comisiones test/comisiones`

### Task 2: Web
Files: apps/web/src/ventas/ComisionesPages.tsx; test `src/ventas/comisiones-108.test.tsx`.
Command: `npx vitest run src/ventas`
