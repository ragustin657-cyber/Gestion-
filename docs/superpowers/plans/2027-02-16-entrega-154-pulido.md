# Entrega 154 — Pulido F.572 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El XML del F.572 avisa lo que ajusta o descarta y no deja que una presentación anterior reemplace a una más nueva.

**Architecture:** Avisos en el parser `leerF572` (`f572-xml.ts`); control de número de presentación en `F572Service.importar` antes de la regla de corrección manual.

**Tech Stack:** NestJS, Prisma, Jest.

**Spec:** docs/superpowers/specs/2027-02-16-entrega-154-pulido-design.md

## Global Constraints
- Textos de aviso exactamente como en la spec.

## Review Focus
- Carga sin meses: no debe avisar.
- Período parcialmente fuera de rango: conservar los meses válidos.
- Presentación igual a la cargada: sigue el flujo normal (no se omite).

---

### Task 1: Avisos y orden de presentaciones

**Files:**
- Modify: `apps/api/src/sueldos/ganancias/f572-xml.ts`, `apps/api/src/sueldos/ganancias/f572.service.ts`
- Test: `apps/api/src/sueldos/ganancias/f572-xml-154.spec.ts`, `apps/api/test/f572-154.e2e-spec.ts`

- [ ] Step 1: Escribir las pruebas (RED).
- [ ] Step 2: Implementar avisos y omisión por número de presentación.
- [ ] Step 3: `npx jest --runInBand src/sueldos/ganancias test/f572-154 test/ganancias-f572` → PASS.
- [ ] Step 4: Commit.
