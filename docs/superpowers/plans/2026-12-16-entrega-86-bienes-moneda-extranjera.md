# Entrega 86 — Bienes de uso en moneda extranjera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** guardar y mostrar el valor en moneda de origen y la cotización de los bienes comprados en moneda extranjera.
**Architecture:** tres campos informativos en `BienUso`; se completan desde la factura (moneda ≠ ARS) o en el alta manual; ficha y listado los muestran. Sin efecto contable.
**Tech Stack:** NestJS + Prisma, React + Mantine.
**Spec:** docs/superpowers/specs/2026-12-16-entrega-86-bienes-moneda-extranjera-design.md

## Global Constraints
- Mensajes literales de la spec. Commits con el trailer. Jest `--runInBand`.

## Review Focus
- Factura en pesos: los campos quedan vacíos.
- Factura en USD con varios renglones de bienes: cada bien con su importe (pesos del renglón / cotización, redondeado a centavos).
- Alta manual con moneda y sin importe o cotización → 'Indique el importe en moneda extranjera y la cotización'.
- Diferencia de redondeo: valorOrigen = round(importe × cotización, 2) exacto, si no 'El valor de origen no coincide con el importe en moneda extranjera por la cotización'.
- Edición de un bien manual sin amortizaciones: se puede corregir la moneda; con amortizaciones solo descripción (como hoy).

### Task 1: API
**Files:** schema.prisma (`monedaCodigo String?`, `valorMonedaOrigen Decimal? @db.Decimal(18,2)`, `cotizacionOrigen Decimal? @db.Decimal(18,6)`), migración `20270125090000_bienes_moneda`, dto.ts (esquemaBien y esquemaEdicionBien: `monedaCodigo`, `valorMonedaOrigen`, `cotizacionOrigen` opcionales), bienes.service.ts (validarMoneda; crearDesdeFactura recibe `moneda?: { codigo, cotizacion }`), comprobantes.service.ts (pasa moneda y cotización si ≠ ARS), listar/obtener devuelven los campos con toFixed.
**Test:** `test/bienes-moneda-86.e2e-spec.ts`:
- 'factura en dólares: el bien guarda el importe en dólares y la cotización'
- 'alta manual en moneda extranjera: validaciones'
- 'factura en pesos: sin moneda extranjera'
Run: `npx jest --runInBand test/bienes-moneda-86 test/bienes-alta`

### Task 2: Web
**Files:** BienesPage.tsx (AltaBien: Select "Moneda" con las monedas del maestro, "Importe en moneda extranjera", "Cotización"; ficha: "Valor en moneda de origen"; listado: columna "Moneda").
**Test:** `src/bienes-uso/bienes-86.test.tsx`.
Run: `npx vitest run src/bienes-uso`
