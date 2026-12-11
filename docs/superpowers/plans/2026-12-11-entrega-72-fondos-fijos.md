# Entrega 72: fondos fijos con rendición — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Circuito de rendición de fondos fijos (borrador, presentada, aprobada, repuesta, anulada) sobre cajas marcadas como fondo fijo.
**Spec:** `docs/superpowers/specs/2026-12-11-entrega-72-fondos-fijos-design.md`

## Review Focus
- Aprobación con la caja cerrada o sin saldo: 400 sin efectos.
- El creador no puede aprobar su rendición.
- La reposición reutiliza la transferencia interna dentro de la misma transacción (moneda igual al fondo).
- Anular una repuesta: 400; anular una aprobada revierte asiento y egreso.
- Usuarios de sucursal solo ven rendiciones de sus cajas.

### Task 1: API (schema, servicio, controlador) — `test/tesoreria-fondos-fijos.e2e-spec.ts`.
### Task 2: Web (ABM de cajas, página de fondos fijos) — `apps/web/src/tesoreria/fondos-fijos-72.test.tsx`, `e2e/fondos-fijos.spec.ts`.
