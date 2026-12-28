# Entrega 165 — pulido de pruebas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** pruebas de concurrencia y de consultas acotadas determinísticas y precisas.
**Spec:** docs/superpowers/specs/2027-02-26-entrega-165-pulido-design.md

## Global Constraints
- Jest siempre `--runInBand` desde apps/api; sin cambios en src.

## Review Focus
- El helper puede contar de menos si una espera no aparece en `pg_blocking_pids` (p. ej. lock consultivo) — la anual sin configuración lo ejercita.
- El espía de `calcular` debe restaurarse aunque la prueba falle.
- La prueba del helper no debe dejar transacciones colgadas si falla.
- Las esperas tienen tope (~5 s) y mensaje claro.
- Las cotizaciones nuevas no deben chocar con las sembradas (upsert).

### Task 1: pruebas
**Files:** test/helpers-bloqueos.ts, test/bloqueos-165.e2e-spec.ts, test/{cajas-146,ventas-nc-aplicacion-145,pulido22-importes,ganancias-anual,compras-moneda-140,intereses-113,pulido29-intereses-correo}.e2e-spec.ts, apps/web/src/ventas/pedido-precio-163.test.tsx
- [ ] Escribir las pruebas, verificar cada una con una mutación del código de producción.
- [ ] Run: `npx jest --runInBand <las 8 suites>` → Expected: PASS
- [ ] Commit
