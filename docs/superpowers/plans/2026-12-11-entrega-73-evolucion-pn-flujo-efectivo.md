# Evolución del PN y flujo de efectivo — Plan (E73)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Emitir el estado de evolución del patrimonio neto y el estado de flujo de efectivo (API + PDF + web).
**Architecture:** Funciones puras de cálculo en `contabilidad/estados/evolucion-flujo.ts` sobre los renglones del ejercicio; el `EstadosService` resuelve el rango y el control contra la situación patrimonial; el controller agrega dos endpoints con PDF; dos páginas web.
**Tech Stack:** NestJS, Prisma, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-11-entrega-73-evolucion-pn-flujo-efectivo-design.md

## Global Constraints
- Base de saldos: sin asientos CIERRE ni REFUNDICION; inicio = fecha < desde o APERTURA.
- Efectivo por defecto: rubro `1.1.01`; error "Rubro de efectivo inexistente".
- Inversión = ACTIVO bajo `1.2`; Financiación = PN o PASIVO bajo `2.2`; resto operativas; filas por rubro de nivel 3.
- Permiso `plancuentas.ver`.

## Review Focus
- Asiento anulado y su contraasiento dentro del período (deben neutralizarse en ambos estados).
- Asiento con efectivo en debe y haber más varias contrapartidas de ambos signos (reparto proporcional y redondeo).
- Período que no empieza en el inicio del ejercicio (el inicio debe incluir lo previo y la apertura).
- Ejercicio cerrado (refundición y cierre excluidos: mismos números).
- Cuentas de PN sin movimiento en el período pero con saldo inicial (columna presente).

### Task 1: API — cálculo, endpoints y PDF
**Files:** Create `apps/api/src/contabilidad/estados/evolucion-flujo.ts`; Modify `estados.service.ts`, `estados.controller.ts`; Test `apps/api/test/contabilidad-evolucion-flujo.e2e-spec.ts`.
**Interfaces — Produces:** `GET /contabilidad/estados/evolucion-pn` → `{ejercicio, desde, hasta, columnas[{clave,codigo,nombre}], filas[{concepto, importes, total}], control}`; `GET /contabilidad/estados/flujo-efectivo` → `{ejercicio, desde, hasta, rubroEfectivo, efectivoInicio, operativas, inversion, financiacion, variacion, efectivoCierre, control}` (actividad = `{total, filas[{codigo,nombre,importe}]}`).
- [ ] Escribir el e2e-spec (4 tests: EEPN con cierre, EFE básico y período parcial, cobro con retención/inversión/depósito, errores); correr → FAIL 404.
- [ ] Implementar `evolucionPn`, `flujoEfectivo`, métodos del servicio y endpoints con PDF; correr → PASS.
- [ ] Commit.

### Task 2: Web
**Files:** Modify `apps/web/src/contabilidad/EstadosPages.tsx`, `paginas/rutas.tsx`, `layout/menu.ts`; Test `apps/web/src/contabilidad/estados-73.test.tsx`; `e2e/estados-73.spec.ts`.
- [ ] Test vitest: `EvolucionPnPage` muestra columnas dinámicas y el control; `FlujoEfectivoPage` muestra los tres bloques y el efectivo al cierre → FAIL.
- [ ] Implementar páginas, rutas `/contabilidad/evolucion-pn` y `/contabilidad/flujo-efectivo`, menú → PASS.
- [ ] E2E: abrir ambas rutas y ver los títulos.
- [ ] Commit.
