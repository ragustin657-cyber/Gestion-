# Entrega 145 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** serializar la anulación de resúmenes/liquidaciones de tarjeta con la conciliación y la aplicación automática de NC con los recibos; menores de E144.

**Architecture:** `bloquear` sobre `MovimientoTesoreria` (origen) y `MovimientoCuentaCorriente` (NC y factura), relectura bajo bloqueo.

**Tech Stack:** NestJS, Prisma, Jest.

**Spec:** docs/superpowers/specs/2027-02-06-entrega-145-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.
- Orden de bloqueo en conciliación: Conciliacion → MovimientoTesoreria → LineaExtracto.

## Review Focus
- Bloqueos mutuos: anular (Resumen/Liquidación → Cupones → MovimientoTesoreria → Caja) contra vincular y contra desvincular/deshacer importación.
- Aplicación automática: autorizar (ComprobanteVenta → … → MovimientoCuentaCorriente) contra recibos y aplicaciones manuales.
- NC sin saldo en la factura tras relectura: se autoriza y queda como saldo a favor.
- `preparar` con `comprobanteAsociadoId` inexistente: el bloqueo no debe romper el mensaje 400 actual.
- Escalas de artículo inexistente o de otra empresa.

---

### Task 1: API
**Files:** `apps/api/src/tesoreria/operaciones/{tarjetas-corporativas.service.ts,tarjetas.service.ts}`, `apps/api/src/ventas/aplicaciones/aplicaciones.service.ts`, `apps/api/src/ventas/comprobantes/comprobantes.service.ts`; tests `apps/api/test/{tarjetas-conciliacion-145,ventas-nc-aplicacion-145,escalas-144}.e2e-spec.ts`.
- [ ] RED: anular + vincular entran las dos (resumen y liquidación); NC con recibo en curso → 400 «El importe supera el saldo disponible». GREEN tras los bloqueos.
- [ ] Run: `npx jest --runInBand test/tarjetas test/ventas-aplicaciones test/ventas-emision test/ventas-nc test/escalas test/tarjeta-corporativa` — Expected: PASS.
