# Entrega 62 — Costo por depósito Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** costo promedio propio de cada depósito, activable con `ConfigStock.costoPorDeposito`; apagado, todo igual que hoy.

**Architecture:** `SaldoStock.valor` guarda el valor por depósito. El motor (`src/stock/motor.ts`), con la casilla encendida, valúa salidas con el saldo del depósito, regulariza por depósito y reparte los `AJUSTE_COSTO` sin depósito en un movimiento por depósito. Encender la casilla inicializa los valores y registra una reclasificación de cero. Las consultas leen `SaldoStock.valor` y los movimientos por depósito.

**Tech Stack:** NestJS 11 + Prisma 6 + Jest; React 19 + Mantine 7 + Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-entrega-62-costo-deposito-design.md`

## Global Constraints
- Casilla apagada: ningún importe ni asiento cambia (toda la suite actual pasa sin tocarla).
- Invariante: Σ `SaldoStock.valor` del artículo = `Articulo.stockValor` con la casilla encendida.
- Migración propia para los campos; desplegar en las tres bases.
- Mensaje de confirmación en la web: `Se valuará el stock de cada depósito al costo promedio actual`.
- Un solo jest a la vez.

## Review Focus
1. Invariante Σ valor por depósito = valor del artículo tras salidas, entradas, transferencias, ajustes, regularizaciones y anulaciones.
2. Valuación por depósito (suma de movimientos) = `SaldoStock.valor` después de encender (reclasificación).
3. Salida que agota el depósito deja su valor en cero; entrada que cubre un depósito negativo lo regulariza al costo de la entrada.
4. `AJUSTE_COSTO` de compras (diferencia de precio, NC/ND) repartido por cantidad entre depósitos; anulación de la factura lo revierte por depósito.
5. Casilla apagada después de encendida: el motor vuelve al comportamiento de hoy.

---

### Task 1: Modelo y encendido
**Files:** `prisma/schema.prisma` + migración (`ConfigStock.costoPorDeposito`, `SaldoStock.valor`), `src/stock/config-stock.service.ts` (+ `stock.controller.ts` esquema): `costoPorDeposito` en obtener/guardar; al pasar de apagado a encendido, `inicializarCostoPorDeposito(tx)`: valores = cantidad × promedio (resto al depósito de mayor cantidad), reclasificación `AJUSTE_COSTO` `origenTipo: 'COSTO_POR_DEPOSITO'` (uno por depósito con importe = valor − Σ movimientos previos del depósito; uno sin depósito por el opuesto); auditoría; `porDeposito(tx)` para el motor.
**Test:** `apps/api/test/costo-deposito.e2e-spec.ts`.
- [ ] Pruebas que fallan: config devuelve `costoPorDeposito: false`; encender con stock en dos depósitos (al promedio 11 tras entradas a 10 y 12) → valores 10×11 y 5×11 con el resto al de mayor cantidad; Σ = stockValor; la suma de movimientos por depósito = valor; reclasificación sin asiento y de suma cero; apagar y volver a encender reinicializa.
- [ ] `npx jest --runInBand test/costo-deposito test/stock-maestros` → PASS. Commit `feat(stock): configuración de costo por depósito`.

### Task 2: Motor por depósito
**Files:** `src/stock/motor.ts` (con `porDeposito`: salida al valor del depósito, entrada suma al depósito, regularización por depósito (no la del artículo), movimientos de solo importe con depósito suman ahí, sin depósito se reparten → un movimiento por depósito, sin positivos al de mayor cantidad; `regularizar: false` también por depósito; total del artículo = suma), `src/stock/documentos/documentos.service.ts` (`revertirOrigen` ya copia `depositoId`; inventario: sobrante al promedio del depósito).
**Test:** `apps/api/test/costo-deposito.e2e-spec.ts` (agregar).
- [ ] Pruebas que fallan: depósito A a 10 y B a 20 → salida de A sale a 10 y de B a 20; promedio general = total/cantidad; transferencia de B a A recalcula A; diferencia de precio de una factura de compra (`AJUSTE_COSTO`) repartida 2/3–1/3 en dos movimientos con depósito; anular la factura lo revierte; salida que agota A deja valor 0; entrada en un depósito negativo regulariza al costo de entrada (asiento al costo); inventario sobrante al promedio del depósito; Σ valores = stockValor tras cada paso; casilla apagada después: salidas al promedio general.
- [ ] `npx jest --runInBand test/costo-deposito test/stock-motor test/stock-compras test/stock-documentos test/stock-ventas test/lotes-motor` → PASS. Commit `feat(stock): costo promedio por depósito en el motor`.

### Task 3: Consultas, pantallas y e2e
**Files:** `src/stock/consultas/consultas-stock.service.ts` (+ controller exportación): Existencias con valor y costo por depósito (`SaldoStock.valor` si la casilla está encendida), kardex filtrado con saldo de valor y costo del depósito, valuación con apertura `depositos: { deposito, valor }[]` (fila *Sin depósito*); web `stock/ConfigStockPage.tsx` (casilla con confirmación), `stock/ExistenciasPage.tsx`, `stock/KardexPage.tsx`, `stock/ValuacionPage.tsx`; `e2e/costo-deposito.spec.ts` encadenado después de `lotes-61b`; `docs/pendientes.md` (ítem 23 hecho).
**Test:** `apps/api/test/costo-deposito.e2e-spec.ts` (agregar) y `apps/web/src/stock/costo-deposito.test.tsx`.
- [ ] Pruebas que fallan (API): existencias por depósito con valor y costo; kardex de A con saldo de valor; valuación con apertura que suma el total; con la casilla apagada, como hoy.
- [ ] Pruebas que fallan (vitest): la configuración pide confirmación al encender; existencias muestra el costo por depósito.
- [ ] e2e: encender la casilla en la configuración y ver la valuación por depósito.
- [ ] vitest, `pnpm build`, e2e del proyecto y `npx jest --runInBand test/costo-deposito test/stock-consultas` → PASS. Commit `feat(web): costo por depósito`.

Al final: suite completa de la API (dos shards), web y e2e completa sobre base nueva; revisión final.
