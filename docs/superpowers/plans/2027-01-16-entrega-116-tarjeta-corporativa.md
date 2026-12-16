# Entrega 116 — Pagos con tarjeta corporativa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** pagar órdenes de pago con tarjeta corporativa y pagar el resumen desde el banco.
**Architecture:** modelos TarjetaCorporativa, ConsumoTarjetaCorporativa, ResumenTarjetaCorporativa; medio TARJETA_CORPORATIVA en PagoService; TarjetasCorporativasService para maestro, consumos y resúmenes.
**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-16-entrega-116-tarjeta-corporativa-design.md

## Global Constraints
- Concepto `TARJETAS_CORPORATIVAS_A_PAGAR` = '2.1.01.004' "Tarjetas corporativas a pagar".
- Origen de tesorería `RESUMEN_TARJETA_CORPORATIVA`; consumos con origenTipo 'OP'.
- Nuevos modelos en MODELOS_DE_EMPRESA.

## Review Focus
- Dos resúmenes simultáneos con el mismo consumo: solo uno lo toma.
- Anular la OP mientras se paga el resumen que incluye su consumo: nunca ambos.
- OP con medios mixtos (transferencia + tarjeta): asiento cuadra y el egreso es solo por la transferencia.
- Resumen en mes contable cerrado o con fecha conciliada: rechazado.
- Tarjeta desactivada con consumos pendientes: el resumen se puede pagar igual.

### Task 1: API
**Files:** prisma + migración; src/tesoreria/operaciones/{tarjetas-corporativas.service.ts, tarjetas-corporativas.controller.ts}; src/pagos/ordenes/{dto.ts,pago.service.ts,anulacion.service.ts}; src/compras/config/conceptos.ts; src/seed/plan-cuentas-modelo.ts; src/compras/comun.ts (bloquear); consultas DESCRIPCIONES; módulo; modelos-empresa; test/tarjeta-corporativa-116.e2e-spec.ts
- [ ] RED → GREEN; `npx jest --runInBand test/tarjeta-corporativa test/pagos test/tarjetas`.
### Task 2: Web
**Files:** apps/web/src/pagos/{MediosPago.tsx,PagoOpPage.tsx,DetalleOrdenPago.tsx}; apps/web/src/tesoreria/TarjetasCorporativasPages.tsx (+ test); menú y rutas.
- [ ] `npx vitest run src/pagos src/tesoreria`.
