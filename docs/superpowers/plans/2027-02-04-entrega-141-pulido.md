# Entrega 141 — pulido (pruebas de anulación) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cubrir con e2e la anulación de OP con movimientos conciliados, el re-endoso antes del rechazo y el rechazo de un cheque en tránsito.

**Architecture:** solo pruebas e2e en `apps/api/test`.

**Tech Stack:** NestJS, Jest, Prisma.

**Spec:** docs/superpowers/specs/2027-02-04-entrega-141-pulido-design.md

## Global Constraints
- Jest siempre `--runInBand`.
- Mensajes en castellano, exactos a los del servicio.

## Review Focus
- Que las pruebas fallen si se quita la desvinculación en `liberarOVerificar`.
- Que la prueba de re-endoso use la fecha del segundo endoso, no la del primero.
- Que el período cerrado bloquee sin cambiar el estado de la OP.

---

### Task 1: e2e de anulación y rechazo

**Files:**
- Create: `apps/api/test/pagos-anulacion-141.e2e-spec.ts`
- Modify: `apps/api/test/tesoreria-traslados.e2e-spec.ts`

- [ ] Escribir las 3 pruebas de anulación y la de cheque en tránsito.
- [ ] Run: `npx jest --runInBand test/pagos-anulacion-141 test/tesoreria-traslados` — Expected: PASS.
- [ ] Commit.
