# Entrega 126 — Pulido: plan

**Spec:** docs/superpowers/specs/2027-01-07-entrega-126-pulido-design.md

## Review Focus
- Un recibo de exactamente 22 renglones y otro de 23.
- Un recibo borrador largo lleva la marca en las dos hojas.
- Una liquidación con retención de Ganancias en 0 no exige la cuenta.
- Un empleado sin categoría o convenio ve solo los conceptos generales.
- Los otros usos de `api()` que esperaban una respuesta vacía siguen recibiendo undefined.

### Task 1: API
- Tests: `src/sueldos/recibo-pdf.spec.ts`, `test/ganancias-liquidacion.e2e-spec.ts`.
- Run: `npx jest --runInBand src/sueldos/recibo-pdf test/ganancias-liquidacion test/sueldos-asiento` → PASS.

### Task 2: Web
- Tests: `apps/web/src/pulido-126.test.tsx`.
- Run: `npx vitest run src/pulido-126.test.tsx src/sueldos src/abm` → PASS.
