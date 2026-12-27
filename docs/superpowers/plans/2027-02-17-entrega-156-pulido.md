# Entrega 156 — Pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un F.572 sin número no rompe la protección de orden; «hasta» inválido se avisa.

**Architecture:** Cambios puntuales en `F572Service.importar` y en `leerF572`.

**Tech Stack:** NestJS, Prisma, Jest.

**Spec:** docs/superpowers/specs/2027-02-17-entrega-156-pulido-design.md

## Global Constraints
- Texto: «Presentación sin número ya importada».

## Review Focus
- Primera importación sin número (sin registro previo): guarda 0.
- Período sin atributo «hasta»: un mes, sin aviso.

---

### Task 1: F.572 sin número y «hasta» inválido

**Files:**
- Modify: `apps/api/src/sueldos/ganancias/f572.service.ts`, `apps/api/src/sueldos/ganancias/f572-xml.ts`
- Test: `apps/api/src/sueldos/ganancias/f572-xml-156.spec.ts`, `apps/api/test/f572-156.e2e-spec.ts`

- [ ] Step 1: Pruebas (RED).
- [ ] Step 2: Implementar.
- [ ] Step 3: `npx jest --runInBand src/sueldos/ganancias test/f572 test/ganancias-f572` → PASS.
- [ ] Step 4: Commit.
