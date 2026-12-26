# Entrega 143 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** serializar altas e importaciones de conciliación, deshacer contra vincular, anular/cerrar OC contra recepciones; cotización con coma y aviso de cotización pendiente.

**Architecture:** `bloquear(tx, 'CuentaBancaria' | 'OrdenCompraRenglon' | 'LineaExtracto', …)` antes de leer; `numeroAR` en `apps/web/src/compras/formato.ts`.

**Tech Stack:** NestJS, Prisma, Jest, React, vitest.

**Spec:** docs/superpowers/specs/2027-02-05-entrega-143-pulido-design.md

## Global Constraints
- Jest `--runInBand`. Mensajes en castellano.
- Orden de bloqueo: cuenta bancaria antes que líneas; renglones de OC antes que la OC.

## Review Focus
- Posibles bloqueos mutuos con otros caminos que toman las mismas filas en otro orden.
- `previsualizar` sigue sin bloquear (solo lectura).
- `numeroAR('1.050')` sigue siendo 1,05 (sin coma, el punto es decimal).
- Deshacer una importación ya deshecha en paralelo: 400 y no 500.
- La etiqueta de cotización pendiente no queda pegada después de cargar la cotización.

---

### Task 1: API
**Files:** `apps/api/src/compras/comun.ts`, `apps/api/src/conciliacion/conciliaciones.service.ts`, `apps/api/src/conciliacion/importaciones.service.ts`, `apps/api/src/compras/ordenes/ordenes.service.ts`; tests `apps/api/test/conciliacion-concurrencia-143.e2e-spec.ts`, `apps/api/test/compras-oc-concurrencia-143.e2e-spec.ts`.
- [ ] RED: altas 201/201, importaciones 2/2 líneas, OC [true,true]. GREEN tras los bloqueos.
- [ ] Run: `npx jest --runInBand test/conciliacion- test/compras-oc test/compras-ir` — Expected: PASS.

### Task 2: Web
**Files:** `apps/web/src/compras/formato.ts`, `FacturaProveedorPage.tsx`, `devolucion-proveedor.tsx`; test `apps/web/src/compras/cotizacion-143.test.ts`.
**Interfaces:** `numeroAR(s: string | number): number`.
- [ ] Run: `npx vitest run src/compras` — Expected: PASS.
