# Entrega 130 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** 4 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-11-entrega-130-pulido-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- Otros lugares que llaman a `vendedorActivo` (pedidos, objetivos, clientes): el mensaje nuevo tiene sentido en todos.
- Filas adicionales con participación «0» o con espacios: ¿error o se ignoran?
- El error de adicionales se muestra en la alerta del formulario (ErrorApi) y no como «Error inesperado».
- Presupuesto: las cargas masivas y la importación siguen actualizando la fecha.
- `exigirMoneda(tx, …)` con la extensión de empresa.

### Task 1: API (vendedor inactivo, exigirMoneda, presupuesto)
Tests: comisiones-asignacion e2e, comisiones-varios-vendedores-110 e2e, pulido17-presupuestos e2e.

### Task 2: Web (filas adicionales sin vendedor)
Tests: pulido-130.test.tsx.
