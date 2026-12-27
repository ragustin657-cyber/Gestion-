# Entrega 146 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** serializar órdenes de pago sobre el mismo saldo y cambios de moneda/sucursal de cajas con sus movimientos y traslados.

**Architecture:** `bloquear` sobre `MovimientoCuentaCorriente` (OP) y `Caja` (modificar); relectura de moneda en `registrarMovimiento`.

**Tech Stack:** NestJS, Prisma, Jest.

**Spec:** docs/superpowers/specs/2027-02-07-entrega-146-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.

## Review Focus
- Bloqueos mutuos: OP crear/modificar (MovimientoCuentaCorriente) contra pagar, anular y lotes de pago; modificar caja (Caja) contra traslados (Caja origen+destino) e ingresos.
- `registrarMovimiento` con monedaCodigo distinta de la caja por diseño (algún camino que registre pesos en una caja extranjera).
- Traslado RECIBIDO_PARCIAL: ¿quedan valores en tránsito?
- OP con imputaciones de otra empresa: el bloqueo filtra por empresa.
- Mensaje cuando cambian moneda y sucursal a la vez.

---

### Task 1: API
**Files:** `apps/api/src/pagos/ordenes/ordenes-pago.service.ts`, `apps/api/src/tesoreria/maestros/tesoreria-maestros.controller.ts`, `apps/api/src/tesoreria/operaciones/tesoreria-comun.ts`; tests `apps/api/test/{pagos-concurrencia-146,cajas-146,escalas-144,ventas-nc-144}.e2e-spec.ts`.
- [ ] RED: dos OP [201,201]; caja con traslado cambia moneda/sucursal; movimiento en otra moneda. GREEN tras los cambios.
- [ ] Run: `npx jest --runInBand test/tesoreria test/pagos test/pulido-121 test/multimoneda test/cajas-146 test/escalas-144 test/ventas-nc-144` — Expected: PASS.
