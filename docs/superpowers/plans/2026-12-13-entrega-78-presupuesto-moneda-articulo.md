# Presupuesto en moneda de hoy y por artículo o cliente Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Comparación del presupuesto en moneda de hoy y presupuesto de ventas por artículo o cliente contra lo facturado.

**Architecture:** `coeficientesHoy` (reusa `informes/calculo.coeficientes`) en `comparacion.service`; `PresupuestoVentasService` nuevo con modelo `PresupuestoVenta`, real desde `renglonesVendidos`. Web: casilla en la comparación y página nueva.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-13-entrega-78-presupuesto-moneda-articulo-design.md

## Global Constraints

- Mensajes exactamente como en el spec.

## Review Focus

- Meses posteriores al último índice (coeficiente 1) y rango que cruza la base.
- Ventas en dólares, NC, comprobantes no autorizados y renglones de bienes de uso (los excluye `renglonesVendidos`).
- Artículo o cliente de otra empresa (tenant) en el PUT.
- Copia de presupuesto con líneas de ventas; bloqueo fuera de borrador.
- Exportación de la comparación en moneda de hoy.

---

### Task 1: API — `apps/api/test/presupuestos-ventas.e2e-spec.ts` RED → moneda de hoy, modelo, servicio de ventas → GREEN.
### Task 2: Web — `apps/web/src/presupuestos/presupuestos-78.test.tsx` → página de ventas y casilla en la comparación; e2e.
