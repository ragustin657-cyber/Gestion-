# Entrega 160: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** contador de descargas en dos componentes web; pruebas de API en los archivos existentes.
**Tech Stack:** React 19 + Mantine + vitest; NestJS + Prisma + jest.
**Spec:** docs/superpowers/specs/2027-02-21-entrega-160-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones.

## Review Focus
- Una descarga que sale bien después de otra que falla tarde: sin error.
- La última descarga falla: se ve su error, no el de la anterior.
- Cambio de filtros con descarga pendiente: sigue sin mostrarse (E159).
- Las pruebas nuevas fallan si se quita la regla que cubren (verificado por mutación).
- SICORE: el total por empleado suma las tres liquidaciones.

### Task 1: tanda E160
**Files:** web `contabilidad/ConsultasContablesPages.tsx`, `impuestos/LibrosIvaPages.tsx`, `contabilidad/exportar-160.test.tsx`; api `test/{ganancias-anual,ganancias-sicore,sire-anulaciones,retenciones-iva-suss}.e2e-spec.ts`.
- [x] Pruebas en rojo; cambios; verde; tsc.
- [x] Commit.
