# Entrega 179 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** transacciones de liquidaciones con 60 s de timeout; decisión E127.
**Spec:** docs/superpowers/specs/2027-03-12-entrega-179-pulido-design.md

## Review Focus
- Que ninguna transacción del servicio haya quedado sin el timeout, ni con opciones duplicadas.
- Que un timeout más largo no cambie el orden de bloqueo ni deje una transacción colgada más de lo razonable.
- Que los caminos que reciben la transacción del llamador (`recalcularEn`, `obtener(id, tx)`) sigan usando la del llamador.

### Task 1
- [x] RED→GREEN: `test/sueldos-timeout-179.e2e-spec.ts` (consulta y recálculo con una lectura de 6 s: 500 → 200).
- [x] tsc de api.
- Verificación: `timeout 500 npx jest --runInBand test/sueldos-timeout-179.e2e-spec.ts test/sueldos-borrador-168.e2e-spec.ts test/bloqueos-165.e2e-spec.ts` → pasa.
