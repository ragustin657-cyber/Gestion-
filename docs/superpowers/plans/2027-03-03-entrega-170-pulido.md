# Entrega 170: pulido — plan

**Spec:** docs/superpowers/specs/2027-03-03-entrega-170-pulido-design.md

### Task 1: costo de remito en partes y descuenta nulo
- Test: `apps/api/test/costo-remito-170.e2e-spec.ts` (3 u a 3,333333 → remito 10,00; tres facturas de 1 → costo 10,00 en `/api/informes/ventas`), `src/sueldos/calculo.spec.ts` (`descuenta: null` → null).
- Código: `src/informes/fuentes/ventas.ts` (acumulado por renglón de remito), `src/sueldos/calculo.ts` (`== null`).
- Run: `npx jest --runInBand costo-remito-170 lotes-64 src/sueldos/calculo.spec src/sueldos/lsd-conceptos`
