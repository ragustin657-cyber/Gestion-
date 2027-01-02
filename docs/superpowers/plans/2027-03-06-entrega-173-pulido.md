# Entrega 173: pulido — plan

**Spec:** docs/superpowers/specs/2027-03-06-entrega-173-pulido-design.md

### Task 1: marcas en recibos cerrados, asignaciones y precio convertido
- Tests: `sueldos-asignaciones-89.e2e-spec.ts` (rubro cambiado tras el cierre: F.931 y cargas sociales iguales; la migración rellena las marcas), `compras-moneda-140.e2e-spec.ts` (0,05 ARS a 1000 → 0,0001 USD sin diferencias).
- Código: migración nueva, `sueldos/importes-recibo.ts`, `sueldos/liquidaciones.service.ts`, `compras/comprobantes/comprobantes.service.ts`.
- Run: `npx jest --runInBand sueldos-asignaciones-89 compras-moneda-140 ganancias-f1359`
