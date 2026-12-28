# Entrega 163: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** pruebas de API en los archivos existentes y una prueba web nueva; mutaciones para validar pruebas que pasan de entrada.
**Tech Stack:** NestJS + Prisma + jest; React + vitest.
**Spec:** docs/superpowers/specs/2027-02-24-entrega-163-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones; sin cambios de código de la aplicación.

## Review Focus
- Cada prueba nueva falla con su mutación (saldo sin lo cobrado después o con lo cobrado antes, sin filtro de sinIntereses, sin asociada del grupo, factura FCE como asociada, sin cotización ni moneda en el precio sugerido, sin sugerencia).
- Las pruebas de E145 aceptan los dos resultados y verifican mensaje y estado en cada uno.
- La espera por bloqueo de la NC no queda colgada (tope de 5 s) ni pasa sin bloqueo.
- Las fechas del cálculo de intereses (16 días, saldo 910) son las del 31/10.
- Las pruebas web no dependen del orden de las respuestas del mock.

### Task 1: tanda E163
**Files:** api `test/{intereses-113,tarjetas-conciliacion-145,ventas-nc-aplicacion-145}.e2e-spec.ts`; web `src/ventas/pedido-precio-163.test.tsx`.
- [x] Pruebas; mutaciones; verde; tsc.
- [x] Commit.
