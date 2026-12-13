# Presupuesto patrimonial, financiero y aprobación Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Líneas patrimoniales, balance presupuestado, presupuesto financiero y circuito de aprobación de presupuestos.

**Architecture:** `PresupuestosService` gana las validaciones y el circuito (`transicion`); `PresupuestoPatrimonialService` nuevo calcula balance y financiero; migración con `EstadoPresupuesto`. Web: estado y acciones en la lista, edición según estado, dos páginas nuevas.

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-13-entrega-77-presupuesto-patrimonial-design.md

## Global Constraints

- Mensajes exactamente como en el spec. Permiso nuevo `presupuesto.aprobar`.

## Review Focus

- Importación de Excel/CSV: ahora reemplaza también líneas patrimoniales y acepta negativos solo en ellas.
- Copiar un presupuesto aprobado: la copia nace en borrador.
- Ejercicio sin apertura (primer ejercicio): saldo inicial cero; el real incluye los asientos manuales de capital.
- Concurrencia de transiciones (lock por presupuesto).
- Presupuestos existentes: vigentes migran a aprobado y quedan bloqueados para edición.

---

### Task 1: API — test `apps/api/test/presupuestos-patrimonial.e2e-spec.ts` RED → servicio, controlador, migración → GREEN; adaptar tests de vigente.
### Task 2: Web — test `apps/web/src/presupuestos/presupuestos-77.test.tsx` RED → páginas → GREEN; e2e.
