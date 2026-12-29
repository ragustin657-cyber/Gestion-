# Entrega 166 — pulido de pruebas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar minors de pruebas de E161, E162 y E165.
**Spec:** docs/superpowers/specs/2027-02-27-entrega-166-pulido-design.md

## Global Constraints
- Jest siempre `--runInBand` desde apps/api; sin cambios en src.

## Review Focus
- La carrera OP/resumen: el primero en quedar en cola tiene que ser el que bloquea primero el consumo (la anulación puede tomar antes otros bloqueos).
- El contracargo en mes cerrado: el 400 viene del asiento al final; todo lo anterior tiene que deshacerse.
- El lector de PDF de la app puede partir o unir textos distinto que pdfkit.
- Las rutas de error de las pruebas no deben dejar pedidos o transacciones vivos.
- El recibo de ventas en la empresa de Tesorería necesita punto de venta.

### Task 1: pruebas
**Files:** test/{tarjeta-corporativa-116,tarjetas-contracargos-115,multimoneda-118,ganancias-anual,bloqueos-165}.e2e-spec.ts
- [ ] Escribir las pruebas y verificar cada una con una mutación del código de producción.
- [ ] Run: `npx jest --runInBand <las 5 suites>` → Expected: PASS
- [ ] Commit
