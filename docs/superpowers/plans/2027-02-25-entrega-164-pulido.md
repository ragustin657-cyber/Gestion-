# Entrega 164: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** pruebas de API en los archivos existentes; mutaciones para validar pruebas que pasan de entrada; esperas por bloqueo (pg_stat_activity) para las carreras.
**Tech Stack:** NestJS + Prisma + jest.
**Spec:** docs/superpowers/specs/2027-02-25-entrega-164-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones; sin cambios de código de la aplicación.

## Review Focus
- Cada prueba nueva falla con su mutación (débitos del banco con signo o en la sección equivocada, sin cotización de la OC, sin moneda de la OC en la recepción, sin cotización de la tabla, sin bloqueo del empleado, sin bloqueo inicial de la caja, sin verificación del 409).
- Las esperas por bloqueo tienen tope y fallan con un mensaje claro.
- El informe por Excel lista los ítems de cada sección con importes positivos.
- La llamada directa a registrarMovimiento no deja datos (la transacción se revierte).
- Las cotizaciones y fechas usadas (1.000 al 05/11, 1.250 al 07/11) son las que lee el código.

### Task 1: tanda E164
**Files:** api `test/{compras-moneda-140,conciliacion-cierre,pulido22-importes,cajas-146}.e2e-spec.ts`, `src/conciliacion/reporte.spec.ts`.
- [x] Pruebas; mutaciones; verde; tsc.
- [x] Commit.
