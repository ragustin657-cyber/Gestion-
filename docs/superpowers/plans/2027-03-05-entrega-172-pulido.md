# Entrega 172: pulido — plan

**Spec:** docs/superpowers/specs/2027-03-05-entrega-172-pulido-design.md

### Task 1: marcas de Ganancias, aviso de la anual y pruebas
- Tests: `ganancias-f1359.e2e-spec.ts` (cambiar exento/no habitual después del cierre no cambia los registros 03 y 04), `ganancias-anual.e2e-spec.ts` (ajuste aplicado en mensual → sin aviso; final de dos años después → aviso), `costo-remito-170.e2e-spec.ts` (índice exacto), `intereses-113.e2e-spec.ts` (orden de carga invertido).
- Código: `prisma/schema.prisma` + migración, `sueldos/liquidaciones.service.ts` (cerrar), `sueldos/ganancias/acumulado.ts` (sumar), `sueldos/ganancias/anual.service.ts` (ver).
- Run: `npx jest --runInBand ganancias-f1359 ganancias-anual costo-remito-170 intereses-113 acumulado`
