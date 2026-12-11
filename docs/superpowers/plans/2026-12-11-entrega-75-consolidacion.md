# Consolidación de empresas — Plan (E75)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Balance consolidado de un grupo de empresas, con eliminaciones por cuenta y control de acceso por empresa.
**Architecture:** Modelo `GrupoConsolidacion` en la empresa controlante; servicio que lee las otras empresas con `PrismaService` (sin extensión de tenant) y `empresaId` explícito, verificando acceso con `UsuarioEmpresa`+rol; controller con ABM, balance y PDF; página web.
**Tech Stack:** NestJS, Prisma, pdfkit, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-11-entrega-75-consolidacion-design.md

## Global Constraints
- Mensajes: "Ya existe un grupo con ese nombre", "Agregue al menos otra empresa al grupo", "No tiene acceso a la contabilidad de <razón social>", "<razón social> no tiene ejercicio contable para la fecha", "Las cuentas de eliminación no se compensan: diferencia X".
- Leer: `plancuentas.ver`; escribir: `contabilidad.cerrar`. Acceso a cada empresa: superadmin o rol con `plancuentas.ver`.
- Saldos: ejercicio de cada empresa que contiene la fecha, sin CIERRE.

## Review Focus
- Usuario que perdió acceso a una empresa del grupo (403, sin datos).
- Empresa del grupo inactiva o eliminada.
- Cuenta que existe en una empresa y no en la controlante (nombre/tipo de otra empresa).
- Planes con tipos distintos para el mismo código (usar el de la controlante; aviso).
- Grupo con muchas empresas en el PDF.

### Task 1: API
**Files:** schema/migración, `src/contabilidad/consolidacion/{consolidacion.service.ts, consolidacion.controller.ts, consolidacion.module.ts}`, `app.module.ts`; Test `test/contabilidad-consolidacion.e2e-spec.ts`.
- [ ] Test (escenario A vende a B; eliminaciones; aviso de no compensación; acceso 403 al crear y al consultar; validaciones 400; PDF) → FAIL.
- [ ] Implementar → PASS. Commit.

### Task 2: Web
**Files:** `apps/web/src/contabilidad/ConsolidacionPage.tsx`, rutas, menú; Test `consolidacion-75.test.tsx`; `e2e/consolidacion-75.spec.ts`.
- [ ] Test vitest (columnas por empresa, eliminación, consolidado, avisos) → FAIL; implementar → PASS; e2e; commit.
