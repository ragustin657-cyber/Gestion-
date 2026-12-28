# Entrega 162: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** pruebas de API en los archivos existentes; mutaciones para validar pruebas que pasan de entrada.
**Tech Stack:** NestJS + Prisma + jest.
**Spec:** docs/superpowers/specs/2027-02-23-entrega-162-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones; sin cambios de código de la aplicación.

## Review Focus
- Cada prueba nueva falla con su mutación (saldo en vez de saldoPesos, control en el reintento, ND sin control, anticipos fuera de la deuda, contracargo fuera de ORIGENES_CLIENTE, sin bloqueo del consumo, sin excluir el cheque diferido, mínimo a la cotización de la OP, imputado a la cotización de la factura).
- La prueba de concurrencia OP/resumen acepta los dos resultados y verifica el estado completo en cada uno.
- El contracargo en mes cerrado no deja contracargo, movimiento ni cambio de estado.
- La conciliación de la E151 cubre noviembre y diciembre en una sola (no puede haber dos abiertas).
- Los mensajes esperados coinciden exactamente con los de la API.

### Task 1: tanda E162
**Files:** api `test/{cobranzas-credito-112,tarjetas-contracargos-115,tarjeta-corporativa-116,retenciones-iva-suss}.e2e-spec.ts`.
- [x] Pruebas; mutaciones; verde; tsc.
- [x] Commit.
