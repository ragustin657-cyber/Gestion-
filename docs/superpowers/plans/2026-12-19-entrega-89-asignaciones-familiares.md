# Asignaciones familiares Implementation Plan

**Goal:** Que las asignaciones familiares pagadas en el recibo se compensen con la seguridad social en el asiento, el F.931, las cargas sociales y el VEP, y que no se embarguen.
**Spec:** docs/superpowers/specs/2026-12-19-entrega-89-asignaciones-familiares-design.md

## Global Constraints
- Asignación = concepto NO_REMUNERATIVO con `rubroExentoGanancias === 'ASIGNACIONES_FAMILIARES'`.
- Jest siempre con `--runInBand`.

## Review Focus
- Un recibo con asignaciones y embargo: la base del embargo no incluye las asignaciones.
- Asignaciones mayores que las contribuciones de seguridad social: compensan aportes y nunca dejan una línea negativa.
- Pagos parciales de las cargas: el pendiente del VEP sigue en [0, total].
- Una liquidación final o un SAC con asignaciones.
- Un concepto con el rubro y clase REMUNERATIVO: se rechaza.

### Task 1: API
- `esAsignacion(c)` en `src/sueldos/importes-recibo.ts`.
- `ImportesRecibo.asignaciones`: `noRemunerativo` y `remuneracionTotal` sin asignaciones.
- `DatosF931.asignaciones` en el campo 15; F.931 y Libro de Sueldos suman el valor.
- Contabilización: las asignaciones van al debe de cargas sociales.
- `detalleF931.asignaciones`; el VEP compensa 351 y después 301 y devuelve `saldoAFavor`.
- Base de embargos sin asignaciones.
- `validarRubro`.
- Tests: `test/sueldos-asignaciones-89.e2e-spec.ts`; se actualiza `f931-diseno.spec`.

### Task 2: Web
- CargasSocialesPage muestra la fila "Asignaciones familiares compensadas" y el aviso de saldo a favor.
- Test: `src/sueldos/asignaciones-89.test.tsx`.
