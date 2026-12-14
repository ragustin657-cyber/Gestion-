# Entrega 93: certificado de trabajo — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** emitir el certificado de trabajo del art. 80 desde la liquidación final cerrada.
**Architecture:** `src/sueldos/certificado-trabajo.ts` (datos + PDF con pdfkit), endpoint en `SalidasSueldosController`, botón en `TarjetaEgreso`.
**Tech Stack:** NestJS, Prisma, pdfkit, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-23-entrega-93-certificado-trabajo-design.md

## Global Constraints
- Mensajes en castellano como en el spec. Jest con `--runInBand`.

## Review Focus
- Empleado con recibos en liquidaciones en borrador: no deben aparecer.
- Recibos de otros empleados de la misma liquidación mensual: no deben aparecer.
- Asignaciones familiares e indemnizatorios fuera del no remunerativo.
- Egreso el último día del mes / ingreso el 31 (cálculo de meses y días).
- Liquidación de otra empresa: 404.

### Task 1: API
**Files:** Create `apps/api/src/sueldos/certificado-trabajo.ts`, `apps/api/src/sueldos/certificado-trabajo.spec.ts`, `apps/api/test/sueldos-certificado-93.e2e-spec.ts`; Modify `apps/api/src/sueldos/salidas.controller.ts`.
**Produces:** `tiempoServicios(ingreso: Date, egreso: Date): { anios: number; meses: number; dias: number }`; `datosCertificadoTrabajo(db, empresaId, liquidacionId)`; `pdfCertificadoTrabajo(d): Promise<Buffer>`.
- [ ] Unit: `tiempoServicios(2021-03-01, 2026-11-15)` → {5, 8, 15}; `(2026-01-31, 2026-02-28)` → {0, 0, 29}; `(2025-11-16, 2026-11-15)` → {1, 0, 0}.
- [ ] E2E: final cerrada con mensual cerrada previa → 200 PDF con "CERTIFICADO DE TRABAJO", CUIL, "Renuncia", "5 años, 8 meses y 15 días", períodos "Mensual 10/2026" y "Final 11/2026", totales; borrador → 400 con el mensaje; mensual → 400.
- [ ] Run RED, implementar, GREEN, commit.

### Task 2: Web
**Files:** Modify `apps/web/src/sueldos/DialogoBaja.tsx` (prop `onCertificado?`), `apps/web/src/sueldos/LiquidacionPage.tsx`; Test `apps/web/src/sueldos/certificado-93.test.tsx`.
- [ ] Test: TarjetaEgreso con `onCertificado` muestra el botón "Certificado de trabajo" y lo llama; sin la prop no lo muestra.
- [ ] RED, implementar (LiquidacionPage pasa `descargar('/sueldos/liquidaciones/:id/certificado-trabajo.pdf', {}, 'certificado-trabajo-legajo-N.pdf')` solo si CERRADA), GREEN, commit.
