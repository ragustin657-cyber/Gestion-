# Entrega 133 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** 5 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-14-entrega-133-pulido-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- `presupuesto(tx, id, true, false)`: los demás llamadores (líneas, cargas, importación, ventas) siguen tocando la fecha.
- Participación «0» con vendedor (¿se manda 0 o error?) y participación con espacios.
- La descripción del Select cuando cambia el tipo a factura o se limpia el asociado.
- El mensaje de vendedor inactivo en la ficha del cliente cuando el vendedor ya era el suyo (no se revalida).

### Task 1: API (presupuesto, pruebas de vendedor inactivo)
Tests: pulido17-presupuestos e2e, comisiones-asignacion e2e.

### Task 2: Web (participación vacía, leyenda, fixture)
Tests: pulido-130.test.tsx, sueldos/ganancias.test.tsx.
