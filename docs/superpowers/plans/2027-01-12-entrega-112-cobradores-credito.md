# Entrega 112 — Cobradores y control de crédito Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Cobradores asignados por cliente y bloqueo de la emisión por límite de crédito o mora.
**Architecture:** modelo Cobrador + campos en Tercero; `controlCredito()` en EmisionService.reservar; filtro en la agenda; web.
**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-12-entrega-112-cobradores-credito-design.md

## Global Constraints
- Jest con `--runInBand`. Mensajes en castellano. Clientes sin límite ni días se comportan como antes.

## Review Focus
- Cliente con saldo a favor: resta de la deuda.
- Deuda en USD: se toma en pesos (saldoPesos).
- Reintento con número reservado: no se vuelve a controlar.
- NC nunca se bloquea.
- Usuario sin permiso que manda excederCredito: 400.

### Task 1: API
**Files:** prisma + migración; packages/shared/src/permisos.ts; src/ventas/cobradores/*; src/terceros/dto.ts; src/ventas/emision/emision.service.ts; src/ventas/comprobantes/{comprobantes.controller.ts,dto.ts}; src/ventas/cobranzas/{agenda.service.ts,cobranzas.controller.ts}; test/cobranzas-credito-112.e2e-spec.ts
- [ ] RED e2e: ABM cobrador; agenda filtrada; límite superado 400 con mensaje; dentro del límite OK; saldo a favor resta; mora 400; NC no bloquea; excederCredito con/sin permiso.
- [ ] GREEN; commit; task-done `npx jest --runInBand test/cobranzas test/ventas`.

### Task 2: Web
**Files:** apps/web/src/paginas/TercerosPage.tsx; apps/web/src/ventas/{CobradoresPage.tsx,CobranzasPages.tsx,ComprobanteVentaPage.tsx,cobranzas-112.test.tsx}; menú
- [ ] RED: campos de la ficha; maestro de cobradores en el menú; filtro de la agenda.
- [ ] GREEN; commit; task-done `npx vitest run src/ventas src/paginas`.
