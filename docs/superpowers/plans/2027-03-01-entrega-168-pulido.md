# Entrega 168 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Consulta del borrador de sueldos consistente bajo un solo bloqueo; tipado del ambiente del ticket ARCA; limpieza de la prueba del ticket.
**Architecture:** `LiquidacionesService.obtener` delega en `obtenerEn` dentro de `tenant.transaccion` cuando la liquidación es borrador y no se pasó transacción.
**Tech Stack:** NestJS 11, Prisma 6, Postgres, jest.
**Spec:** docs/superpowers/specs/2027-03-01-entrega-168-pulido-design.md

## Global Constraints
- Mensajes y comentarios en español; jest con `--runInBand` desde `apps/api`.

## Review Focus
- Llamadas a `obtener` con una transacción explícita (cerrar, reabrir y otras) no cambian de comportamiento.
- Una liquidación cerrada no abre transacción ni toma bloqueo al consultarse.
- Que la transacción más larga no supere el timeout con liquidaciones grandes.
- La liquidación borrada entre la primera lectura y la transacción sigue dando 404.
- El tipado de `AmbienteArca` no rompe a los llamadores de `guardarTokenArca`.

### Task 1: borrador bajo un bloqueo, ambiente tipado, limpieza de prueba

**Files:**
- Modify: `apps/api/src/sueldos/liquidaciones.service.ts`, `apps/api/src/arca/config-arca.service.ts`, `apps/api/test/arca-token-167.e2e-spec.ts`
- Test: `apps/api/test/sueldos-borrador-168.e2e-spec.ts`

- [ ] Prueba: un cierre que llega en `recibosPagados` (después del recálculo) queda esperando el bloqueo de la consulta; la respuesta es 200 'BORRADOR' y luego la liquidación queda CERRADA. RED: «cerró antes».
- [ ] `obtener` abre `tenant.transaccion` para borradores sin transacción y llama a `obtenerEn`. GREEN.
- [ ] `guardarTokenArca(…, filtro: { ambiente: AmbienteArca; servicio: string }, …)` sin `as`.
- [ ] La prueba del ticket borra su empresa en `afterAll`.
- [ ] Commit.
