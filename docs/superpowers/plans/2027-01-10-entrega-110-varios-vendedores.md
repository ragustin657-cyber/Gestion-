# Entrega 110 — Varios vendedores por factura Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Repartir la comisión de una factura entre el vendedor principal y adicionales.
**Architecture:** JSON `vendedoresAdicionales` en el comprobante; `repartir()` puro; `pendientes()` reparte y deduplica por vendedor; índices con vendedor.
**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-10-entrega-110-varios-vendedores-design.md

## Global Constraints
- Jest con `--runInBand`. Mensajes en castellano. Comprobantes sin adicionales se comportan exactamente como antes.

## Review Focus
- Un vendedor diferido (total ≤ 0) y otro liquidado sobre el mismo cobro: el diferido sigue pendiente, sin duplicar al otro.
- Anular un cobro liquidado a dos vendedores: cada uno descuenta lo suyo.
- Redondeo: la suma de los repartos es exactamente la comisión.
- NC de una factura compartida, momento FACTURADO.
- Validaciones: suma ≥ 100, repetido, igual al principal, inactivo, sin principal.

### Task 1: API
**Files:** prisma/schema.prisma + migraciones; src/ventas/comisiones/{reparto.ts,reparto.spec.ts,calculo.service.ts}; src/ventas/comprobantes/{dto.ts,comprobantes.service.ts}; test/comisiones-varios-vendedores-110.e2e-spec.ts
**Produces:** `repartir<T extends {vendedorId; comision; neto; cobrado}>(r: T, adicionales: {vendedorId: string; participacion: string}[]): T[]`; comprobante con `vendedoresAdicionales`.
- [ ] RED unit: reparto 70/30 de 10.01 → [7.01, 3.00]; sin adicionales → [r]; neto y cobrado repartidos.
- [ ] RED e2e: factura con adicional 30 %: dos renglones 21.00/9.00; liquidar con uno diferido; anular cobro; NC FACTURADO; validaciones; ventas del mes repartidas.
- [ ] GREEN; commit; task-done `npx jest --runInBand src/ventas/comisiones test/comisiones`.

### Task 2: Web
**Files:** apps/web/src/ventas/{ComisionesPages.tsx,ComprobanteVentaPage.tsx,comisiones-110.test.tsx}
- [ ] RED: `EditorVendedoresAdicionales` agrega, quita y muestra el % del principal.
- [ ] GREEN; commit; task-done `npx vitest run src/ventas`.
