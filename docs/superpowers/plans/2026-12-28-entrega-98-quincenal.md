# Entrega 98 — Liquidación quincenal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** primera quincena como anticipo, descontada en la mensual.

**Architecture:** `TipoLiquidacion.QUINCENA`, `Empleado.pagoQuincenal`; `liquidarQuincena` en calculo.ts (reusa liquidarMes con un jornalizado equivalente); `LiquidacionesService.calcular` agrega unidades de la quincena y el renglón 690 en mensual/final; cierre sin asiento; reapertura bloqueada; LSD omite 690.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-28-entrega-98-quincenal-design.md

## Global Constraints
- Código del renglón de anticipo: '690', clase DESCUENTO, sin concepto, nombre 'Anticipo primera quincena'.
- Mensajes exactos de la spec.

## Review Focus
- Mensual de empleados sin pago quincenal: sin cambios.
- Asiento de la mensual balancea con el 690 contra Sueldos a pagar.
- Quincena en borrador bloquea el cierre de la mensual/final.
- Reapertura de la quincena bloqueada con la mensual cerrada.
- LSD de la mensual con 690 no falla.

---

### Task 1: Cálculo — `liquidarQuincena(e, conceptos, novedades, anio, mes, diasQ)` en calculo.ts; tests en calculo.spec.ts (mensualizado 15 días = mitad de básico + antig − aportes; jornalizado por días cargados; ignora presentismo/horas extra).
### Task 2: API — schema/migración, crear/cerrar/reabrir/novedades/calcular, contabilización, LSD, licencias, empleados; e2e `test/sueldos-quincenal-98.e2e-spec.ts`.
### Task 3: Web — tipo al crear, período, ficha de empleado, panel de novedades; test `src/sueldos/quincenal-98.test.tsx`.
