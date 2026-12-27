# Entrega 144 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** serializar NC contra la misma factura, escalas, márgenes por rubro y cierre/reapertura de conciliación; precio de vuelta al de la orden sin cotización.

**Architecture:** `bloquear` sobre `ComprobanteVenta` (asociada), `RubroArticulo`/`Articulo`, `ListaPrecios` y `CuentaBancaria` (después de la conciliación, como en cerrar).

**Tech Stack:** NestJS, Prisma, Jest, React, vitest.

**Spec:** docs/superpowers/specs/2027-02-05-entrega-144-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.
- Orden de bloqueo en conciliación: Conciliacion → CuentaBancaria → LineaExtracto.

## Review Focus
- Bloqueos mutuos: NC (borrador → asociada) contra la emisión (borrador → asociada) y contra la aplicación automática.
- Cerrar/reabrir (Conciliacion → CuentaBancaria) contra crear/importar/deshacer (CuentaBancaria → …).
- Escalas de artículo: el bloqueo de `Articulo` contra otros caminos que bloquean artículos (stock, costos).
- El precio restituido sin cotización respeta los renglones editados a mano.
- Mensajes del tope de NC iguales a los de la emisión.

---

### Task 1: API
**Files:** `apps/api/src/compras/comun.ts`, `apps/api/src/ventas/comprobantes/comprobantes.service.ts`, `apps/api/src/ventas/precios/{escalas.ts,precios.service.ts}`, `apps/api/src/conciliacion/conciliaciones.service.ts`; tests `apps/api/test/{ventas-nc-144,escalas-144,conciliacion-concurrencia-143}.e2e-spec.ts`.
- [ ] RED: NC [201,201]; escalas y márgenes 409; dos abiertas; cerrada con pendiente. GREEN tras los bloqueos.
- [ ] Run: `npx jest --runInBand test/ventas-nc-144 test/escalas-144 test/conciliacion- test/rubros-escalas test/ventas-emision` — Expected: PASS.

### Task 2: Web
**Files:** `apps/web/src/compras/formato.ts`; test `apps/web/src/compras/cotizacion-143.test.ts`.
- [ ] Run: `npx vitest run src/compras` — Expected: PASS.
