# Entrega 95 — Licencias Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Registrar licencias especiales y sin goce; las sin goce reducen días en mensual, final y SAC.
**Architecture:** Modelo `LicenciaEmpleado` + `LicenciasService`; `EmpleadoCalc.diasSinGoce` en calculo.ts; página web.
**Tech Stack:** NestJS, Prisma, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-25-entrega-95-licencias-design.md

## Global Constraints
- Mensajes en español; fechas DD/MM/AAAA en errores.
- Jest con `--runInBand`.

## Review Focus
1. Licencia sin goce que cruza dos meses: cada mensual resta solo sus días.
2. Sin goce mayor que los días trabajados: días no negativos.
3. Licencia en mes con liquidación cerrada (sin goce bloquea; con goce no).
4. Superposición con vacaciones en ambos sentidos.
5. Fecha imposible (30/02) rechazada.

### Task 1: API (modelo, servicio, cálculo, liquidación)
**Files:** schema.prisma, migración, modelos-empresa.ts, `src/sueldos/licencias.service.ts`, `licencias.controller.ts`, sueldos.module.ts, calculo.ts, liquidaciones.service.ts, vacaciones.service.ts.
**Interfaces:** `diasSinGoceEntre(tx, empleadoId, desde, hasta): Promise<number>`; `EmpleadoCalc.diasSinGoce?: number`.
- [ ] Unit tests en calculo.spec.ts (mensual con 10 sin goce → básico 20/30; SAC resta días; no negativo).
- [ ] e2e `test/sueldos-licencias-95.e2e-spec.ts`: CRUD, avisos de tope, superposición con vacaciones, fecha inválida, sin goce cruzando meses recalcula borradores, bloqueo con mensual cerrada.
- [ ] Implementar, verde, commit.
Test: `npx jest --runInBand src/sueldos/calculo.spec.ts test/sueldos-licencias-95.e2e-spec.ts test/sueldos-vacaciones`

### Task 2: Web
**Files:** `apps/web/src/sueldos/LicenciasPage.tsx`, rutas.tsx, menu.ts, test `licencias-95.test.tsx`.
- [ ] Tests: tabla muestra tipo legible y días; formulario envía POST con datos; avisos se muestran.
- [ ] Implementar, verde, commit.
Test: `npx vitest run src/sueldos/licencias-95.test.tsx`
