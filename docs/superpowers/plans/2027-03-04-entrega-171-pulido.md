# Entrega 171: pulido — plan

**Spec:** docs/superpowers/specs/2027-03-04-entrega-171-pulido-design.md

### Task 1: índice y prueba del período
- Test: `apps/api/test/costo-remito-170.e2e-spec.ts` (facturas 3, 4 y 5/11; informe del 4/11 → 3,34; `pg_indexes` con `remitoRenglonId` → 1).
- Código: `prisma/schema.prisma`, migración `20270316090000_renglon_venta_remito_idx`.
- Run: `npx jest --runInBand costo-remito-170`
