# Entrega 118 — Monedas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** operar en cualquier moneda habilitada por la empresa, no solo ARS/USD.
**Architecture:** catálogo global con código ARCA + habilitación por empresa; validación en los servicios; cotización por la moneda del documento; generalización de USD a "extranjera".
**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-24-entrega-118-monedas-design.md

## Global Constraints
- Mensajes: `La moneda XXX no está habilitada`, `Una orden de pago admite una sola moneda extranjera`, `ARS y USD están siempre habilitadas`.
- Informes en dólares y flujo de fondos: siguen en USD.

## Review Focus
- Factura de venta en EUR: cotización del EUR (no la del USD), monId 060 en ARCA y QR.
- Lista de precios en EUR pedida desde un comprobante en USD: conversión cruzada vía pesos.
- OP con comprobantes en USD y medio en EUR → rechazo.
- Moneda deshabilitada después de usarla: los documentos viejos se ven y se aplican; solo se impiden nuevos.
- Saldos por moneda en cuenta corriente de cliente/proveedor con EUR.

### Task 1: API — catálogo, habilitación, validación y cotizaciones
**Files:** prisma + migración; src/monedas/*; DTOs con moneda; servicios de alta; packages/shared (zona ARCA); test/monedas-118.e2e-spec.ts
- [ ] `npx jest --runInBand test/monedas test/compras test/ventas test/pagos test/tesoreria`.

### Task 2: API — generalizar USD → moneda del documento
**Files:** comprobantes de compra/venta, pedidos, lotes, precios, OP, consultas, emisión ARCA, libro IVA digital, mails; test/monedas-118.e2e-spec.ts
- [ ] mismo comando.

### Task 3: Web
**Files:** hook useMonedas, selectores, MonedasPage, formato, medios de pago, cuentas corrientes.
- [ ] `npx vitest run`.
