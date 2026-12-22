# Entrega 134: pulido — plan

**Spec:** docs/superpowers/specs/2027-01-27-entrega-134-pulido-design.md

## Review Focus
- Ajuste por inflación y Ganancias: el año por defecto el 31/12 a la noche en un navegador UTC.
- Auditoría: `hasta` con un día solo incluye lo hecho a las 23:30 de ese día argentino; `desde=2026-02-30` es 400, no 500.
- FIJO: valores ya compuestos o sin acentos no cambian de largo.
- Participación negativa o con texto en vendedores adicionales.
- Semestre de Ganancias en junio y julio (`mes <= 6`).

### Task 1: API (FIJO compuesto y rango de auditoría)
- Test: `src/impuestos/formato/escritor.spec.ts`, `src/auditoria/rango.spec.ts`. Run: `npx jest --runInBand formato/escritor auditoria/rango`.

### Task 2: Web (fechas por defecto en hora argentina, auditoría y participación)
- Test: `src/pulido-134.test.tsx`. Run: `npx vitest run src/pulido-134.test.tsx src/impuestos src/sueldos src/ventas`.
