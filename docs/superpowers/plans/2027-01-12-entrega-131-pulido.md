# Entrega 131 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** 5 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-12-entrega-131-pulido-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- Arqueo de una caja inactiva: un arqueo con contado distinto de cero (no la deja en cero), el cierre de caja (`cierra`) y el saldo a la fecha del arqueo frente al saldo de hoy.
- `libreDisponible` con saldos negativos (notas de crédito) y la lista de pendientes (que sigue con su propio cálculo).
- El orden de los controles en `modificar` de la orden de pago: estado antes que versión; el lote de pagos (`verificarFueraDeLote`).
- La web de la orden de pago trata el 400 «solo borrador» igual que antes.
- Participación «0,00» o con coma en la fila adicional.

### Task 1: API (orden de pago, arqueo)
Tests: disponible.spec, pagos-op e2e, pulido-121 e2e, stock-ventas e2e.

### Task 2: Web (fila adicional con 0)
Tests: pulido-130.test.tsx.
