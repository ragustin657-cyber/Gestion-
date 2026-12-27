# Entrega 152 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Libros con período obligatorio y saldo inicial en la cuenta corriente de proveedores.

**Architecture:** `periodoObligatorio(desde, hasta)` en `compras/consultas/consultas.service.ts`, usado por `libroIva` y por el controlador del Diario cuando hay `formato`. `cuentaCorriente` calcula `saldoInicialPesos` con todos los movimientos del proveedor y las aplicaciones de OP anteriores a «desde».

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7, jest, vitest.

**Spec:** docs/superpowers/specs/2027-02-14-entrega-152-pulido-design.md

## Global Constraints
- Mensajes: «Indique las fechas desde y hasta», «La fecha desde no puede ser posterior a la fecha hasta».
- Importes con dos decimales como string (`f2`).

## Review Focus
- Aplicaciones de OP anuladas o de otro tercero no deben mover el saldo inicial.
- Movimientos de cliente (ORIGENES_CLIENTE) del mismo tercero no entran al saldo inicial.
- Anticipos (ANTICIPO) anteriores a «desde» y su aplicación posterior.
- Pantallas web que exportan el libro IVA o el Diario sin fechas: el error debe verse.
- Clientes de la API que llamaban al libro IVA sin fechas.

---

### Task 1: Período obligatorio y saldo inicial

**Files:**
- Modify: `apps/api/src/compras/consultas/consultas.service.ts`, `apps/api/src/contabilidad/consultas/consultas.controller.ts`, `apps/web/src/compras/consultas/CuentaCorrientePage.tsx`, `apps/web/src/contabilidad/ConsultasContablesPages.tsx`, `docs/pendientes.md`
- Test: `apps/api/test/libros-152.e2e-spec.ts`, `apps/api/test/ctacte-152.e2e-spec.ts`, `apps/web/src/compras/consultas/CuentaCorrientePage.test.tsx`, `apps/web/src/contabilidad/exportar-152.test.tsx`

- [ ] Step 1: tests RED (400 sin período, saldo inicial '1210.00' con filas [['FC','605.00','1815.00'],['OP','-1210.00','605.00']]).
- [ ] Step 2: implementar; Step 3: GREEN; Step 4: commit.

Run: `cd apps/api && npx jest --runInBand test/libros-152 test/ctacte-152 test/compras-consultas`
Expected: PASS
