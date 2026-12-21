# Entrega 124 — Pulido: plan

**Spec:** docs/superpowers/specs/2027-01-05-entrega-124-pulido-design.md

## Global Constraints
- Los archivos de campos fijos no pueden cambiar de largo.

## Review Focus
- Un emoji (par sustituto) en un nombre dentro de un campo fijo del Libro de Sueldos: el largo de la línea no cambia.
- Un archivo que ya era latin1 puro sale idéntico byte a byte.
- El F.931 y el F.1359 siguen controlando el largo de los registros.
- Un usuario con `correo.configurar` sigue viendo Prueba e Informe.
- La importación de tarjetas sigue funcionando sin el import de `TarjetasPages`.

### Task 1: API
- Tests: `src/impuestos/formato/escritor.spec.ts`, `test/lsd-liquidacion.e2e-spec.ts`, `test/pulido-120.e2e-spec.ts`, `test/tarjeta-corporativa-116.e2e-spec.ts`.
- Run: `npx jest --runInBand src/impuestos/formato test/lsd-liquidacion test/pulido-120 test/tarjeta-corporativa-116 test/sueldos-f931` → PASS.

### Task 2: Web
- Tests: `apps/web/src/pulido-124.test.tsx`.
- Run: `npx vitest run src/pulido-124.test.tsx src/tesoreria src/correo src/ventas` → PASS.
