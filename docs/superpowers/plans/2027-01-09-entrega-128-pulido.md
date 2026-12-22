# Entrega 128 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver 6 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-09-entrega-128-pulido-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- Conciliación con tolerancia mayor que 31 días: la ventana de la referencia no puede ser menor que la tolerancia.
- Tarjetas: destildar, editar el costo a mano y volver a tildar no debe pisar lo editado.
- Aviso de devolución: con retenidoEmpresa en cero y calculado negativo (devolución 0) el texto debe tener sentido.
- PDF de la hoja con calculado negativo: el signo se muestra una sola vez.
- Pedido sin depósito con artículos sin control de stock: sin aviso.

### Task 1: API (sugerencias, Ganancias, hoja PDF, pedidos)
Tests: sugerencias.spec, calculo.spec, ventas-pedidos e2e.

### Task 2: Web (propuesta de tarjetas, hoja de Ganancias)
Tests: pulido-128.test.tsx, tarjetas-115.test.tsx.
