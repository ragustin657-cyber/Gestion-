# Entrega 147 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** que ningún egreso de caja la deje en negativo en su fecha ni en un día posterior.

**Architecture:** `disponibleCaja` (mínimo del saldo acumulado desde la fecha) reemplaza `saldoCaja` de hoy en los controles de sobregiro.

**Tech Stack:** NestJS, Prisma, Jest.

**Spec:** docs/superpowers/specs/2027-02-08-entrega-147-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.

## Review Focus
- Fechas: `fecha` del movimiento con hora o zona distinta de la guardada (lte/gt sobre la misma fecha).
- Movimientos anulados y en otra moneda dentro de la misma caja.
- Pagos de OP con varias cajas y fechaPago; pago de sueldos que antes usaba min(fecha, hoy).
- Anulación de ingreso: su efectivo ya usado por un egreso intermedio.
- Rendición de fondo fijo con fecha anterior al último ingreso del fondo.

---

### Task 1: API
**Files:** `apps/api/src/tesoreria/operaciones/{tesoreria-comun,cajas.service,fondos-fijos.service,bancos.service,depositos.service,traslados.service,ingresos.service}.ts`, `apps/api/src/pagos/ordenes/pago.service.ts`, `apps/api/src/sueldos/pagos.service.ts`; test `apps/api/test/caja-saldo-fecha-147.e2e-spec.ts`.
- [ ] RED: egreso/traslado/depósito/transferencia con fecha anterior → 201; anulación de ingreso con egreso intermedio → 200. GREEN tras `disponibleCaja`.
- [ ] Run: `npx jest --runInBand test/caja-saldo-fecha-147 test/tesoreria test/pagos test/sueldos` — Expected: PASS.
