# Entrega 122 — Pulido Implementation Plan

**Goal:** resolver los menores 1 a 10 de la spec.
**Spec:** docs/superpowers/specs/2027-01-28-entrega-122-pulido-design.md

## Global Constraints
- Mensajes en castellano, exactos como en la spec.

## Review Focus
- La migración de claves foráneas en una base con datos huérfanos (se limpian antes) y con `limpiarBase`.
- `conUnicidad` con `meta.target` como arreglo o como nombre de restricción.
- El nombre del archivo del Libro y el resto de las descargas de sueldos.

### Task 1: API (1 a 5)
Test: `test/pulido-122.e2e-spec.ts`, `src/comun/errores.spec.ts`.

### Task 2: Web (6 a 10)
Test: `apps/web/src/pulido-122.test.tsx`.
