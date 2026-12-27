# Entrega 153 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Roles de la demo al día, op.ver en la cuenta corriente y menores de E152.

**Architecture:** `sembrarDemo` sincroniza permisos de roles existentes por `empresaId_nombre`; la página de cuenta corriente usa `useAuth().puede('op.ver')`; `periodoObligatorio` queda como única validación de período.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7, jest, vitest.

**Spec:** docs/superpowers/specs/2027-02-15-entrega-153-pulido-design.md

## Global Constraints
- Mensajes: «La fecha desde no puede ser posterior a la fecha hasta», «Formato inválido: use xlsx o pdf».
- La sincronización de la demo solo agrega permisos.

## Review Focus
- Un rol de otra empresa con el mismo nombre no debe recibir permisos.
- Un rol de la demo borrado o renombrado no debe romper el seed.
- La cuenta corriente con solo «hasta» y pagos posteriores sobre documentos del período.
- Filas «Anticipo» sin op.ver.
- Libros IVA de Impuestos con fechas válidas siguen descargando.

---

### Task 1: Roles de la demo, op.ver y menores de E152

**Files:**
- Modify: `apps/api/src/seed/demo.ts`, `apps/api/src/compras/consultas/consultas.service.ts`, `apps/api/src/contabilidad/consultas/consultas.controller.ts`, `apps/api/src/impuestos/libros-iva/libros.controller.ts`, `apps/web/src/compras/consultas/CuentaCorrientePage.tsx`, `apps/web/src/impuestos/LibrosIvaPages.tsx`, `apps/web/src/compras/consultas/LibroIvaComprasPage.tsx`, `docs/pendientes.md`
- Test: `apps/api/test/demo-153.e2e-spec.ts`, `apps/api/test/ctacte-153.e2e-spec.ts`, `apps/web/src/compras/consultas/cc-153.test.tsx`, `apps/web/src/impuestos/exportar-153.test.tsx`

- [ ] Step 1: tests RED; Step 2: implementar; Step 3: GREEN; Step 4: commit.

Run: `cd apps/api && npx jest --runInBand test/demo-153 test/ctacte-153 test/libros-152 test/ctacte-152 test/impuestos-libros test/seed`
Expected: PASS
