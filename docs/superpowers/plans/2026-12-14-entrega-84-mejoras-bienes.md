# Entrega 84 — Mejoras de bienes de uso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Mejoras que suman valor y vida útil a un bien, con su asiento y su efecto en amortización, baja y planilla.
**Architecture:** `MejoraBienUso`; `calculo.ts` gana `valorTotal`, `finDeVida` y tramos por mejora en `acumuladaEsperada`; `MejorasService`/`MejorasController` en `bienes-uso/:id/mejoras`.
**Tech Stack:** NestJS + Prisma; React + Mantine.
**Spec:** docs/superpowers/specs/2026-12-14-entrega-84-mejoras-bienes-design.md

## Global Constraints
- Mensajes exactos de los tests. Migración `20270123090000_mejoras_bienes`.

## Review Focus
- Mejora sobre bien de carga inicial (acumulada inicial).
- Venta de un bien con mejoras (asiento por el total).
- Reexpresión de la planilla con la mejora en otro mes.
- Mejora el mismo mes del alta.
- Bien con baja anulada y mejoras.

---
### Task 1: Cálculo
**Files:** `apps/api/src/bienes-uso/calculo.ts`, `calculo.spec.ts`.
- [ ] RED: casos de mejora (extiende, sin meses, dos mejoras, baja, carga inicial). FAIL.
- [ ] GREEN. PASS. Commit.

### Task 2: API
**Files:** schema + migración, modelos-empresa, `mejoras.service.ts`, `mejoras.controller.ts`, módulo, `bienes.service.ts`, `bajas.service.ts`, `amortizacion.service.ts`, `planilla.service.ts`; test `apps/api/test/bienes-mejoras-84.e2e-spec.ts`.
- [ ] RED e2e. FAIL. - [ ] GREEN + `test/bienes-*.e2e-spec.ts`. Commit.

### Task 3: Web
**Files:** `apps/web/src/bienes-uso/BienesPage.tsx`, test `bienes-84.test.tsx`.
- [ ] RED: la ficha lista mejoras, valor total y fin de vida; el formulario manda la mejora. FAIL. - [ ] GREEN. Commit.
