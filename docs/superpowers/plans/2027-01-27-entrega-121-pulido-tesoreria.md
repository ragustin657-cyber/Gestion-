# Entrega 121 — Pulido tesorería Implementation Plan

**Goal:** resolver los menores 1 a 4 de la spec.
**Spec:** docs/superpowers/specs/2027-01-27-entrega-121-pulido-tesoreria-design.md

## Global Constraints
- Mensajes en castellano, exactos como en la spec.

## Review Focus
- El tercero: la web manda siempre los dos indicadores; un PATCH parcial de otro campo no debe fallar.
- La caja: la moneda se bloquea con cualquier movimiento (también anulado) o cheque, aunque el saldo sea cero.
- El régimen: `updateMany` sobre terceros queda acotado a la empresa.

### Task 1: Validaciones de tercero, caja, arqueo y régimen
Test: `test/pulido-121.e2e-spec.ts` (4 tests). Modify: `terceros.service.ts`, `tesoreria-maestros.controller.ts`, `cajas.service.ts`, `config-pagos.service.ts`.
