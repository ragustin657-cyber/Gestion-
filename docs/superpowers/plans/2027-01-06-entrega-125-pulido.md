# Entrega 125 — Pulido: plan

**Spec:** docs/superpowers/specs/2027-01-06-entrega-125-pulido-design.md

## Review Focus
- Un cheque endosado en una orden luego anulada y vuelto a endosar en otra: se toma la orden pagada.
- Desvincular y deshacer una importación con la nueva clave foránea (SET NULL) no dejan líneas en estado CONCILIADA sin vínculo.
- Un importe con formato «00» y decimales no se convierte en texto.
- La migración corre sobre una base con vínculos huérfanos.
- Un cheque endosado por otro circuito (sin orden de pago) cae a la fecha de emisión.

### Task 1: API
- Tests: `test/tesoreria-endoso.e2e-spec.ts`, `src/conciliacion/interprete.spec.ts`.
- Run: `npx jest --runInBand test/tesoreria-endoso test/tesoreria-rechazos src/conciliacion test/conciliacion` → PASS.
