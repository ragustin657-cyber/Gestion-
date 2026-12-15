# Entrega 107 — comisiones por artículo/rubro y margen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** porcentaje de comisión por artículo o rubro y base margen, calculados al autorizar.
**Spec:** docs/superpowers/specs/2027-01-07-entrega-107-comisiones-articulo-margen-design.md

## Global Constraints
- Decimal con 2 decimales; porcentajes 0–100; comprobantes viejos sin cambio de resultado.

## Review Focus
- Comprobante con descuento general y bonificación por renglón (los netos de renglón vs neto del comprobante).
- Moneda extranjera (costo en pesos, neto en moneda, cobrado en pesos).
- ND heredando vendedor; NC; cheques rechazados y anulaciones con la nueva comisión (proporcionalidad).
- Artículo sin costo, servicio, renglón sin artículo, margen negativo.
- Comprobantes autorizados antes (comisionImporte null).

### Task 1: API
Files: prisma/schema.prisma (+migración), src/ventas/comisiones/{comision-comprobante.ts (nuevo), calculo.service.ts, dto.ts, vendedores.service.ts}, src/ventas/emision/emision.service.ts, src/articulos/{articulos.controller,articulos.service,rubros.controller,rubros.service}.ts.
Tests: `src/ventas/comisiones/comision-comprobante.spec.ts` (artículo > rubro > vendedor; margen; margen negativo; descuento general), e2e `test/comisiones-articulo-margen-107.e2e-spec.ts` (liquidación con % por artículo y con margen; comprobante viejo igual que antes).
Command: `npx jest --runInBand src/ventas/comisiones test/comisiones`

### Task 2: Web
Files: apps/web/src/ventas/ComisionesPages.tsx, apps/web/src/ventas/RubrosArticulosPage.tsx, formulario de artículo; test `src/ventas/comisiones-107.test.tsx`.
Command: `npx vitest run src/ventas src/articulos`
