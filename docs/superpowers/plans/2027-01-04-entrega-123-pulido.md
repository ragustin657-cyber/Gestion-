# Entrega 123 — Pulido: plan

**Spec:** docs/superpowers/specs/2027-01-04-entrega-123-pulido-design.md

## Global Constraints
- Los mensajes de error van en castellano, con el texto exacto de la spec.

## Review Focus
- Un superadmin no cuenta como administrador: una empresa administrada solo por un superadmin no queda bloqueada por la verificación (antes = 0).
- El reingreso de un usuario (activo: true) no dispara la verificación.
- La rectificativa del Libro de Sueldos también pasa por `renglon03`.
- Una cuenta de ajuste que no tiene movimientos sigue sin poder dejar de ser imputable.
- El alta de una subcuenta no manda `tipo`.

### Task 1: API (fechas, plan de cuentas, administradores, LSD, certificado)
- Tests: `src/informes/calculo.spec.ts`, `src/pagos/consultas/texto-retencion.spec.ts`, `test/pulido-123.e2e-spec.ts`, `test/lsd-liquidacion.e2e-spec.ts`.
- Run: `npx jest --runInBand src/informes src/pagos/consultas test/pulido-123 test/lsd-liquidacion` → PASS.

### Task 2: Web (cuenta raíz, detalle de retenciones)
- Tests: `apps/web/src/pulido-123.test.tsx`.
- Run: `npx vitest run src/pulido-123.test.tsx` → PASS.
