# Entrega 161: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** pruebas de API en los archivos existentes; mutaciones para validar pruebas que pasan de entrada.
**Tech Stack:** NestJS + Prisma + jest.
**Spec:** docs/superpowers/specs/2027-02-22-entrega-161-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones; sin cambios de código de la aplicación.

## Review Focus
- La prueba del día exacto del endoso falla si la comparación pasa a `<=` (verificado).
- El espía del QR se restaura aunque la prueba falle.
- La aplicación con moneda deshabilitada usa la cotización cargada después de deshabilitar.
- Las búsquedas de la línea del extracto no dependen de otras cuentas.
- El cheque en tránsito: ningún movimiento de cuenta corriente con su id.

### Task 1: tanda E161
**Files:** api `test/{pagos-anulacion-141,tesoreria-traslados,multimoneda-118}.e2e-spec.ts`.
- [x] Pruebas; mutaciones; verde; tsc.
- [x] Commit.
