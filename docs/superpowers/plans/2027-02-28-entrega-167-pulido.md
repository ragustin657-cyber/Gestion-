# Entrega 167 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** borrador consultado durante un cierre o un borrado; guardado del ticket de ARCA probado; robustez de pruebas.
**Spec:** docs/superpowers/specs/2027-02-28-entrega-167-pulido-design.md

## Global Constraints
- Jest siempre `--runInBand` desde apps/api.

## Review Focus
- `obtener` devuelve `...l` con la liquidación releída: los recibos y demás datos se leen después, fuera de la transacción del recálculo.
- La liquidación cerrada durante la espera no se recalcula (no se tocan recibos numerados).
- `extender` exportado no cambia el comportamiento de TenantPrisma.
- `guardarTokenArca` recibe el empresaId explícito además del filtro de la extensión.
- `enEspera` no oculta un rechazo: el pedido se sigue esperando y su error llega a la prueba.

### Task 1: borrador, ticket y pruebas
**Files:** src/sueldos/liquidaciones.service.ts, src/arca/config-arca.service.ts, src/prisma/tenant-prisma.service.ts, test/sueldos-borrador-167.e2e-spec.ts, test/arca-token-167.e2e-spec.ts, test/helpers-bloqueos.ts, test/{bloqueos-165,tarjetas-contracargos-115,tarjeta-corporativa-116,ganancias-anual,cajas-146,pulido22-importes}.e2e-spec.ts
- [ ] Pruebas RED (borrador cerrado y borrado), arreglo, GREEN; prueba del ticket con mutación borrar+crear.
- [ ] Run: `npx jest --runInBand <suites tocadas>` → Expected: PASS
- [ ] Commit
