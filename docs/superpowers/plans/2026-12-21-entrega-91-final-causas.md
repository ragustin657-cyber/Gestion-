# Final: fallecimiento, jubilación y falta de preaviso — Implementation Plan

**Goal:** Nuevas causas de egreso FALLECIMIENTO y JUBILACION y el descuento optativo por falta de preaviso en la renuncia.
**Spec:** docs/superpowers/specs/2026-12-21-entrega-91-final-causas-design.md

## Global Constraints
- Jest siempre con --runInBand.

## Review Focus
- Un descuento por falta de preaviso mayor que el neto: el neto queda en 0, no negativo.
- Contabilización: el renglón 350 no se suma a indemnizaciones ni va a cargas sociales, y el asiento balancea.
- F.931 y no remunerativo: el renglón 350 no se resta del no remunerativo.
- Fallecimiento con tope y Vizzoti.
- Pasar la causa de renuncia a otra con la marca puesta: validación al modificar.

### Task 1: API
- Enum CausaEgreso + FALLECIMIENTO, JUBILACION; `EgresoEmpleado.descontarPreaviso`.
- `liquidarFinal` (`DatosFinal.descontarPreaviso`).
- Contabilización, importesRecibo, RENGLONES_FIJOS 350, zod, CAUSAS_EGRESO.
- Tests: unit en calculo.spec y `test/sueldos-final-causas-91.e2e-spec.ts`.

### Task 2: Web
- DialogoBaja con las causas nuevas y el checkbox "Descontar preaviso no otorgado" para la renuncia.
- Test: `src/sueldos/final-causas-91.test.tsx`.
