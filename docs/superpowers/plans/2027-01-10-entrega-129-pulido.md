# Entrega 129 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** dos arreglos de órdenes de pago y cuatro pruebas faltantes.
**Spec:** docs/superpowers/specs/2027-01-10-entrega-129-pulido-design.md

## Global Constraints
- Mensajes en castellano; `version` opcional para no romper clientes existentes.

## Review Focus
- Guardar dos veces seguidas el mismo borrador desde la web: la segunda no debe dar 409.
- Guardar y después «Confirmar» desde la web: la confirmación usa la versión nueva.
- Edición concurrente entre la lectura y el updateMany: 409, no «solo borrador».
- Disponible con lo comprometido exactamente igual al saldo: 0 disponible.
- Notas de crédito (saldo negativo) con lo comprometido de más.

### Task 1: API (versión de la OP, disponible con signo, pruebas)
Tests: pagos-op e2e, disponible.spec, sugerencias.spec, ventas-pedidos e2e, conciliacion-vinculos e2e.

### Task 2: Web (versión al guardar, prueba de tarjetas)
Tests: pulido-129.test.tsx, pulido-128.test.tsx.
