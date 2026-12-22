# Entrega 132 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** 6 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-13-entrega-132-pulido-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- `toLocaleString('es-AR')` en el servidor (ICU completo de Node) y en los PDF/hoja que muestran los avisos.
- El orden lote → estado → versión en `modificar`; una orden borrador nunca está en un lote.
- La recarga tras el error pisa lo que el usuario estaba editando: ¿es aceptable cuando la orden ya no es editable? ¿El error sigue visible?
- Pendientes con saldo negativo (notas de crédito) y lo comprometido exacto.
- La leyenda de la nota con asociado en una nota de crédito sin asociado (no aparece).

### Task 1: API (avisos, lote, pendientes)
Tests: calculo.spec, pagos-masivos e2e, pagos-op e2e.

### Task 2: Web (recarga, leyenda, 0.00)
Tests: pulido-129.test.tsx, pulido-130.test.tsx.
