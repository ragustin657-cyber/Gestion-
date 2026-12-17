# Entrega 119 — Validación de entradas Implementation Plan

**Goal:** parámetros mal formados responden 400 y las fechas inexistentes se rechazan.
**Spec:** docs/superpowers/specs/2027-01-25-entrega-119-validaciones-design.md

## Global Constraints
- Mensajes en castellano: «Parámetro inválido», «Identificador inválido», «Fecha inválida».

## Review Focus
- Un error de Prisma por un bug del código (no del usuario) ahora sale 400: ¿hay algún caso donde eso oculte un error real?
- Esquemas de fecha reemplazados que antes aceptaban otra forma (opcional, nullish) siguen aceptando lo mismo.
- Fechas en `.refine`/`.transform` encadenados después del reemplazo.

### Task 1: Red de seguridad en el filtro de Prisma
Test: `test/validaciones-119.e2e-spec.ts` «parámetros de consulta inválidos dan 400» (ninguna URL de la lista responde 5xx).
Modify: `src/comun/prisma-exception.filter.ts`.

### Task 2: Fecha estricta única
Test: `test/validaciones-119.e2e-spec.ts` «fechas inexistentes dan 400» (feriado, cotización y contracargo con 30/02 o 31/02 → 400 «Fecha inválida»).
Modify: `src/comun/esquemas.ts` (`zFechaIso`, `zFecha`), `src/compras/comun.ts` (re-exporta), y los 19 archivos con el regex solo.
