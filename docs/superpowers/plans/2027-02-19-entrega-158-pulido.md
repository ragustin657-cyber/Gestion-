# Entrega 158: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores descrita en la spec.
**Architecture:** cambios acotados en web (compras y tesorería) y pruebas nuevas en api.
**Tech Stack:** React 19 + Mantine + vitest; NestJS + jest.
**Spec:** docs/superpowers/specs/2027-02-19-entrega-158-pulido-design.md

## Global Constraints
- Textos en español; sin cambios de esquema.

## Review Focus
- Devolución en USD sin cotización: precio '0', no NaN.
- Cotización «1,125» o «1125»: sin aviso.
- Formato de tarjetas: modelos que fallan no dejan el formulario vacío para siempre.
- Reabrir el formato de otra tarjeta: se carga la nueva.
- Superadmin no cuenta como administrador.

### Task 1: tanda E158
**Files:** `apps/web/src/compras/{devolucion-proveedor.tsx,formato.ts,FacturaProveedorPage.tsx}`, `apps/web/src/tesoreria/ImportacionTarjetas.tsx`; pruebas `apps/web/src/compras/devolucion-158.test.tsx`, `apps/web/src/compras/consultas/cc-153.test.tsx`, `apps/web/src/tesoreria/formato-tarjetas-158.test.tsx`, `apps/api/test/{usuarios-158,ganancias-liquidacion}.e2e-spec.ts`.
- [x] Pruebas en rojo; cambios; verde; tsc.
- [x] Commit.
