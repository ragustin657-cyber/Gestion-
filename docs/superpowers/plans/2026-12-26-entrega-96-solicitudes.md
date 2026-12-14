# Entrega 96 — Solicitudes con aprobación Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** circuito pedir → aprobar/rechazar/cancelar de vacaciones y licencias.

**Architecture:** modelo `SolicitudAusencia` aparte; al aprobar se llama a `VacacionesService.crearEn(tx, d)` / `LicenciasService.crearEn(tx, d)` (refactor de `crear`) dentro de la misma transacción. Al pedir se usa `validarEn(tx, d)` público de cada servicio.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-26-entrega-96-solicitudes-design.md

## Global Constraints
- Permiso `sueldos.solicitar`: 'Solicitar vacaciones y licencias'; migración lo agrega a roles Administrador.
- Mensajes: 'No puede aprobar una solicitud propia', 'No puede rechazar una solicitud propia', 'La solicitud ya está resuelta', 'Solo quien la pidió puede cancelarla', 'Indique el motivo del rechazo', 'La solicitud se superpone con otra pendiente del empleado (DD/MM/AAAA al DD/MM/AAAA)', 'Indique el año de las vacaciones', 'Indique el tipo de licencia'.
- Modelo nuevo en `MODELOS_DE_EMPRESA`.

## Review Focus
- Aprobar con la liquidación del mes ya cerrada entre pedido y aprobación: error de la carga directa, la solicitud queda pendiente.
- Dos solicitudes pendientes superpuestas del mismo empleado: la segunda se rechaza al pedir.
- Aprobar dos veces (carrera): la segunda da 'La solicitud ya está resuelta' (fila bloqueada FOR UPDATE).
- Usuario con solo sueldos.solicitar no ve las de otros ni puede aprobar (403).
- Vacaciones aprobadas recalculan el borrador del mes.

---

### Task 1: API
**Files:** schema.prisma, migración `20270201090000_solicitudes_ausencia`, `packages/shared/src/permisos.ts`, `src/prisma/modelos-empresa.ts`, `src/sueldos/solicitudes.service.ts`, `src/sueldos/solicitudes.controller.ts`, `sueldos.module.ts`, `vacaciones.service.ts` (crearEn/validarEn), `licencias.service.ts` (crearEn/validarEn), test `test/sueldos-solicitudes-96.e2e-spec.ts`.

- [ ] Test e2e (RED): pedir vacaciones y licencia con avisos; validaciones (superposición con pendiente, con período, año/tipo faltante); listar por estado y `mias`; aprobar crea el período (y recalcula borrador) / la licencia; aprobar propia 400; rechazar sin motivo 400, con motivo ok; cancelar por otro 400; resuelta 400; permisos 403.
- [ ] Implementar; GREEN; commit.
- Test command: `npx jest --runInBand test/sueldos-solicitudes-96 test/sueldos-licencias-95 test/sueldos-vacaciones`

### Task 2: Web
**Files:** `apps/web/src/sueldos/SolicitudesPage.tsx`, ruta `/sueldos/solicitudes`, menú 'Solicitudes' tras Licencias, test `src/sueldos/solicitudes-96.test.tsx`.
- [ ] Test (RED): tabla con estado, botones Aprobar/Rechazar según permiso, Cancelar solo propias pendientes; diálogo de pedido; rechazo pide motivo.
- [ ] Implementar; GREEN; commit.
- Test command: `npx vitest run src/sueldos/solicitudes-96.test.tsx`
