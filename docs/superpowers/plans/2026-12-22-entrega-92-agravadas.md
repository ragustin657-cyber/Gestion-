# Indemnizaciones agravadas — Implementation Plan

**Goal:** Agravantes en el egreso (art. 182, art. 245 bis y otros importes) con sus renglones en la final.
**Spec:** docs/superpowers/specs/2026-12-22-entrega-92-agravadas-design.md

## Global Constraints
- Jest con --runInBand.

## Review Focus
- Cambiar la causa en un egreso con agravantes: la validación al modificar.
- Ganancias: exentos y no en la bruta.
- Contabilización a la cuenta de indemnizaciones y el F.931 sin estos importes.
- Discriminatorio con el tope del 300 aplicado (porcentaje sobre el importe topeado).
- Varios OTRO con el mismo código 362 en el Libro de Sueldos.

### Task 1: API
- `EgresoEmpleado.agravantes Json @default("[]")`.
- `DatosFinal.agravantes`, liquidarFinal, validaciones (zod y servicio), salida del egreso.
- Ganancias exentos, RENGLONES_FIJOS.
- Tests: unit en calculo.spec y `test/sueldos-agravadas-92.e2e-spec.ts`.

### Task 2: Web
- DialogoBaja: sección "Indemnizaciones agravadas y otros importes"; la TarjetaEgreso las lista.
- Test: `src/sueldos/agravadas-92.test.tsx`.
