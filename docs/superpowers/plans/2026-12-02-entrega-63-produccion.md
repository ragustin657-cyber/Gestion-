# Entrega 63 — Producción Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** fórmulas por producto y órdenes de producción con terminación en partes que consumen insumos (con lotes y costo por depósito) y dan de alta el producto al costo de insumos más conversión.

**Architecture:** módulo nuevo `src/produccion/` (`formulas.service.ts`, `ordenes.service.ts`, controladores, DTOs). La terminación usa `MotorStock` y `lotes.ts` (E61) con `origenTipo: 'PRODUCCION'`, `origenId` = parte. El asiento de la parte es Mercaderías contra la cuenta de conversión, más regularizaciones. La anulación usa `revertirOrigen`.

**Tech Stack:** NestJS 11 + Prisma 6 + Jest; React 19 + Mantine 7 + Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-entrega-63-produccion-design.md`

## Global Constraints
- Mensajes exactos de la spec §2–§3.
- Enums en su propia migración; modelos en `MODELOS_DE_EMPRESA`; desplegar en las tres bases.
- Permisos: alta y operación `stock.operar`; consultas `stock.ver`.
- Un solo jest a la vez.

## Review Focus
1. Costo del producto = Σ consumo (al costo del depósito, con lotes) + conversión; asiento balanceado y Mercaderías = valuación.
2. Anular una parte con el lote del producto ya vendido → error de E61; anular restaura insumos, producto, cantidades y estado.
3. Consumo real distinto del teórico y redondeos (cantidadPorUnidad de 6 decimales, partes de 4).
4. Insumos con serie (cantidad entera) y producto con lote obligatorio.
5. Máquina de estados: terminar en *Terminada* (de más), no en *Cerrada*; anular parte en *Cerrada*; anular orden con partes vigentes.

---

### Task 1: Modelo y fórmulas
**Files:** `prisma/schema.prisma` + migraciones (enums `EstadoOrdenProduccion`, `EstadoParteProduccion`, `TipoMovimientoStock` + `PRODUCCION_CONSUMO`/`PRODUCCION_ALTA`; modelos `Formula`, `FormulaRenglon`, `OrdenProduccion`, `OrdenProduccionRenglon`, `ParteProduccion`), `src/prisma/modelos-empresa.ts`, create `src/produccion/produccion.module.ts`, `formulas.service.ts`, `formulas.controller.ts` (`/api/produccion/formulas`), `dto.ts`; registrar en `app.module.ts`.
**Test:** `apps/api/test/produccion-formulas.e2e-spec.ts`.
- [ ] Pruebas que fallan: alta con insumos y merma, consulta, edición (reemplaza renglones), activar/desactivar; artículo sin stock → mensaje; producto como insumo → mensaje; insumo repetido → mensaje; segunda fórmula del producto → mensaje; costo de conversión sin cuenta → mensaje; permisos (sin `stock.operar` → 403).
- [ ] `npx jest --runInBand test/produccion-formulas` → PASS. Commit `feat(produccion): fórmulas`.

### Task 2: Órdenes de producción (alta, consulta, cerrar, anular, PDF)
**Files:** `src/produccion/ordenes.service.ts`, `ordenes.controller.ts` (`/api/produccion/ordenes`), numeración `ORDEN_PRODUCCION`.
**Test:** `apps/api/test/produccion-ordenes.e2e-spec.ts`.
- [ ] Pruebas que fallan: alta desde la fórmula (`cantidadPorUnidad` = cantidad × (1 + merma) / base, 6 decimales; planificada; costo de conversión copiado; *Pendiente*; depósito del producto por defecto); alta con insumos manuales; sin fórmula y sin insumos → mensaje; fórmula inactiva → mensaje (manual permitido); listado por estado; cerrar desde *Pendiente*; anular sin partes; PDF con los insumos.
- [ ] `npx jest --runInBand test/produccion-ordenes test/produccion-formulas` → PASS. Commit `feat(produccion): órdenes de producción`.

### Task 3: Terminación en partes, anulación y trazabilidad
**Files:** `ordenes.service.ts` (`terminar`, `anularParte`), `src/stock/consultas/consultas-stock.service.ts` (rótulo `Producción N° <orden>-<parte>`, `insumos` en la trazabilidad de un lote producido).
**Test:** `apps/api/test/produccion-partes.e2e-spec.ts`.
- [ ] Pruebas que fallan: terminar 4 de 10 (insumos A 2/u a 10 y B 1/u a 30, conversión 5/u) → consumos −80/−120, alta 4 a (200+20)/4 = 55, asiento Mercaderías D 20 / conversión H 20, orden *En curso*, consumida; consumo real distinto; insumos con lote (FEFO y elegidos) y producto con lote obligatorio; insumo con serie y cantidad no entera → mensaje; terminar todo → *Terminada*, terminar de más en *Terminada* con aviso, en *Cerrada* → mensaje; anular una parte restaura stock, asiento, cantidades y estado; anular parte con el lote del producto vendido → mensaje E61; anular parte en *Cerrada* sigue *Cerrada*; anular orden con partes vigentes → mensaje; costo por depósito encendido: insumos al costo de su depósito; trazabilidad del lote producido con sus insumos; kardex con el rótulo.
- [ ] `npx jest --runInBand test/produccion-partes test/produccion-ordenes test/lotes-consultas test/costo-deposito` → PASS. Commit `feat(produccion): terminación en partes y trazabilidad`.

### Task 4: Pantallas y e2e
**Files:** web `src/produccion/` (`FormulasPage.tsx`, `OrdenesProduccionPage.tsx`, `OrdenProduccionPage.tsx` con *Terminar* (cantidad, fecha, insumos con cantidad real y *Lotes*, lote del producto), *Cerrar*, *Anular*, partes con *Anular*, PDF), menú Stock → *Producción* y rutas; `e2e/produccion.spec.ts` encadenado después de `costo-deposito`; `docs/pendientes.md` (ítem 22 hecho).
**Test:** `apps/web/src/produccion/produccion.test.tsx`.
- [ ] Pruebas que fallan (vitest): cuerpo de la fórmula; insumos propuestos al elegir el producto; cuerpo de *Terminar* con cantidades reales y lotes; etiquetas de estado; menú y rutas.
- [ ] e2e: fórmula, orden desde la fórmula, terminar una parte y ver la orden *En curso* con el producto en existencias.
- [ ] vitest, `pnpm build`, e2e del proyecto y `npx jest --runInBand test/produccion-` → PASS. Commit `feat(web): producción`.

Al final: suite completa de la API (dos shards), web y e2e completa sobre base nueva; revisión final.
