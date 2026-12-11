# Distribución de resultados Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Asistente para registrar la distribución de resultados aprobada por la asamblea, con su asiento y su anulación.

**Architecture:** Módulo `src/contabilidad/distribucion/` (servicio + controlador) importando ContabilidadModule; modelo `DistribucionResultados`; cuentas y conceptos nuevos en el plan modelo con migración de backfill. Página web nueva.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-11-entrega-76-distribucion-resultados-design.md

## Global Constraints

- Mensajes de error exactamente como en el spec.
- Permisos: ver `plancuentas.ver`; registrar/anular `contabilidad.cerrar`.
- Origen del asiento `DISTRIBUCION_RESULTADOS`.

## Review Focus

- Distribución concurrente del mismo ejercicio: una sola vigente (bloqueo del ejercicio).
- Reabrir el ejercicio distribuido con distribución vigente: bloqueado.
- Empresa existente sin las cuentas nuevas (plan propio): mensaje claro de concepto sin cuenta.
- Destinos con cuenta de otra naturaleza (activo/resultado): rechazados.
- Reserva legal con tope ya alcanzado: sugerida 0, sin pedir confirmación.

---

### Task 1: API (modelo, cuentas, previa, registrar, anular, listar)

**Files:**
- Modify: `apps/api/prisma/schema.prisma`, `src/seed/plan-cuentas-modelo.ts`, `src/compras/config/conceptos.ts`, `src/prisma/modelos-empresa.ts`, `src/contabilidad/cierre/cierre-ejercicio.service.ts`, `src/app.module.ts`
- Create: migración `20270116090000_distribucion_resultados`, `src/contabilidad/distribucion/{distribucion.service.ts,distribucion.controller.ts,distribucion.module.ts}`
- Test: `apps/api/test/contabilidad-distribucion.e2e-spec.ts`

Steps: escribir los casos API del spec (previa 300000/15000; tope 5000; pérdidas 50000→12500; registrar con remanente; errores; anular y redistribuir; pérdida; reabrir bloqueado) → RED → implementar → GREEN → commit.

### Task 2: Web

**Files:**
- Create: `apps/web/src/contabilidad/DistribucionResultadosPage.tsx`, `apps/web/src/contabilidad/distribucion-76.test.tsx`, `e2e/distribucion-76.spec.ts`
- Modify: `apps/web/src/paginas/rutas.tsx`, `apps/web/src/layout/menu.ts`

Steps: test web (precarga reserva sugerida, remanente visible, POST con destinos) → RED → página → GREEN → e2e → commit.
