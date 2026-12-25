# Entrega 142 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** línea en 0 fuera del informe de conciliación, saldo inicial concurrente estricto y recálculo de precios convertidos en la factura de proveedor.

**Architecture:** filtro en `secciones` (API); prueba e2e estricta; función pura `reconvertir` en `apps/web/src/compras/formato.ts` usada por un efecto en `FacturaProveedorPage`.

**Tech Stack:** NestJS, Jest, React, vitest.

**Spec:** docs/superpowers/specs/2027-02-04-entrega-142-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Textos en castellano.
- Un precio editado a mano no se pisa.

## Review Focus
- Importes `'0.00'` y `'-0'` tratados como cero.
- Cambiar a una moneda extranjera sin cotización: el precio queda como estaba hasta cargarla, y se convierte entonces.
- Renglones sin origen (cargados a mano) no cambian.
- Volver a la moneda de la OC restituye el precio original.
- La etiqueta no acumula sufijos.

---

### Task 1: API

**Files:** Modify `apps/api/src/conciliacion/reporte.ts`, `apps/api/src/conciliacion/reporte.spec.ts`, `apps/api/test/pulido22-importes.e2e-spec.ts`

- [ ] Pruebas: `una línea del banco en 0 no figura en ninguna sección (E142)`; cuadre contra `v[5]`; saldo inicial `[200,200,200]` y una fila.
- [ ] Run: `npx jest --runInBand src/conciliacion/reporte.spec.ts test/pulido22-importes` — Expected: la de línea en 0 falla; luego PASS.

### Task 2: Web

**Files:** Modify `apps/web/src/compras/formato.ts`, `apps/web/src/compras/GrillaRenglones.tsx` (campo opcional `precioOrigen`), `apps/web/src/compras/FacturaProveedorPage.tsx`; Test `apps/web/src/compras/reconvertir-142.test.ts`

**Interfaces:** `export interface PrecioOrigen { precio: string; monedaCodigo: string; cotizacion: string; convertido: string; etiqueta: string }`; `reconvertir<R extends { precioUnitario: string; etiqueta?: string; precioOrigen?: PrecioOrigen }>(rs: R[], factura: { monedaCodigo: string; cotizacion: string }): R[]`.

- [ ] Pruebas de `reconvertir`: convierte al cambiar moneda; sin cotización deja igual y convierte al cargarla; respeta edición manual; renglón sin origen igual; vuelta a la moneda original; etiqueta sin sufijo duplicado.
- [ ] Run: `npx vitest run src/compras` — Expected: PASS.
