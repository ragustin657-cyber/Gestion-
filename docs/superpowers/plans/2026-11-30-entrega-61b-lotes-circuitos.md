# Entrega 61b — Lotes en transferencias, inventario y devoluciones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** lote y serie en transferencia, inventario físico, remito de devolución, NC de venta con devolución, devolución al proveedor y casilla *Devuelve mercadería*; sin rechazos de la 61b.

**Architecture:** reusa `src/stock/lotes/lotes.ts` (61). Agrega `devolvibles(tx, origen)` (fondo por renglón de origen: salido por lote − devuelto por remitos de devolución − devuelto por NC) y `movimientosDevolucion(...)` (valida o propone lo devolvible, costo de salida por lote). La transferencia entra con el `loteId` de la salida; el inventario calcula la diferencia por lote. La NC de venta guarda sus lotes en `ComprobanteVentaRenglonLote` como la factura.

**Tech Stack:** NestJS 11 + Prisma 6 + Jest; React 19 + Mantine 7 + Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-entrega-61b-lotes-circuitos-design.md`

## Global Constraints
- Mensajes exactos de la spec §2–§4 (`Indique los lotes contados de <código>`, `El lote <lote> de <código> no salió en el remito <número>`, `… no salió en la factura <letra número>`, `El número de serie <s> de <código> no salió en …`, `Del lote <lote> de <código> se pueden devolver <q>`, `La salida de <código> es anterior al control de lote: regularice con un inventario`).
- Se elimina `rechazar61b` y sus usos (y las pruebas de la 61 que los esperaban pasan a probar el circuito con lote).
- Artículos sin control: sin cambios.
- Un solo jest a la vez.

## Review Focus
1. Un lote devuelto por remito de devolución no puede volver a entrar por NC (y al revés).
2. Inventario: lotes con saldo omitidos cuentan cero; la suma de diferencias por lote = cantidad del renglón; saldo lote = saldo artículo después.
3. Transferencia anulada: los lotes vuelven al depósito de origen.
4. NC de venta: borrador editado conserva lotes; prevalidar revalida contra lo devolvible.
5. Casilla de compras con serie fuera del depósito: −1 con aviso, nunca bloquea por stock.

---

### Task 1: Transferencia e inventario por lote
**Files:** `src/stock/documentos/dto.ts` (TRANSFERENCIA renglón `lotes`/`series`; INVENTARIO renglón `lotes: {loteId?, codigo?, vencimiento?, cantidadContada}[]` y `series`), `documentos.service.ts` (`transferir`: salidas con `movimientosSalida(..., incluirVencidos: true, tomados)`, entrada con el mismo `loteId`, sin validar vencidos; `inventariar`: por lote — sobrante al promedio, faltante del lote; omitidos = 0; series 0/1), `lotes.ts` (motor: no validar vencido en `TRANSFERENCIA`/`INVENTARIO`); quitar `rechazar61b` de documentos.
**Test:** `apps/api/test/lotes-61b-documentos.e2e-spec.ts`.
- [ ] Pruebas que fallan: transferencia con lotes elegidos y con propuesta (incluye vencido) → saldos por lote en origen y destino; series; anular la transferencia restaura; inventario: lote contado de más (sobrante al promedio), de menos, omitido (= 0), lote nuevo con vencimiento, serie contada 0, serie nueva; asiento de sobrantes/faltantes; sin lotes → `Indique los lotes contados de <código>`; sin control: igual que hoy.
- [ ] `npx jest --runInBand test/lotes-61b-documentos test/stock-documentos test/lotes-motor test/lotes-entradas` → PASS. Commit `feat(stock): lotes en transferencias e inventario`.

### Task 2: Devoluciones de venta con lote
**Files:** `lotes.ts` (`devolvibles(tx, { remitoRenglonIds?, facturaId?, articuloId })` → por lote `{ loteId, codigo, vencimiento, cantidad, costoUnitario }`; `movimientosDevolucion(...)` con validaciones y propuesta; error de ventas anteriores al control), `ventas/remitos/dto.ts` + `remitos.service.ts` (`crearDevolucionEnTx` con lotes; quitar rechazo; `GET ventas/remitos/devolvibles-lotes?remitoRenglonId=`), `ventas/comprobantes` + `stock/ventas-stock.ts` (NC con devolución: `guardarLotes` también para NC con `devuelveMercaderia`, `prevalidar` revalida, `alEmitir` entra esos lotes al costo de salida; quitar rechazo; `GET ventas/comprobantes/:id/devolvibles-lotes?articuloId=`).
**Test:** `apps/api/test/lotes-61b-ventas.e2e-spec.ts`.
- [ ] Pruebas que fallan: remito con L1 4 + L2 3 → devolución de 2 sin lotes propone y entra a L1/L2 según salió, al costo de salida; lote que no salió → mensaje; más de lo devolvible → mensaje; serie obligatoria; NC con devolución de la factura (directa y desde remito) con lotes; devuelto por remito → la NC ya no puede devolver ese lote (y al revés: el remito de devolución sigue bloqueado por la regla E54); borrador de NC conserva lotes; ventas anteriores al control → mensaje; endpoints de devolvibles.
- [ ] `npx jest --runInBand test/lotes-61b-ventas test/lotes-salidas test/remitos-devolucion test/stock-ventas test/ventas-facturar-remitos` → PASS. Commit `feat(stock): devoluciones de venta con lote`.

### Task 3: Devolución al proveedor y casilla con lote
**Files:** `compras/devoluciones/devoluciones-proveedor.service.ts` (+ esquema: renglones `lotes`/`series`; `movimientosSalida`; quitar rechazo), `compras/comprobantes/dto.ts` (lotes del renglón: `{ codigo?, loteId?, vencimiento?, cantidad }` con refinamiento según el caso), `stock/compras-stock.ts` (casilla: `movimientosSalida` con `forzar` en cada movimiento; serie fuera del depósito → −1 con aviso), quitar `rechazar61b` de `lotes.ts`.
**Test:** `apps/api/test/lotes-61b-compras.e2e-spec.ts`.
- [ ] Pruebas que fallan: devolución al proveedor con lotes elegidos y con propuesta; anular restaura; casilla con lotes; casilla con stock insuficiente del lote en BLOQUEAR → 201 con aviso de lote negativo; casilla con serie fuera del depósito → aviso; casilla de serie sin series → mensaje.
- [ ] `npx jest --runInBand test/lotes-61b-compras test/devolucion-proveedor test/stock-compras test/lotes-salidas` → PASS. Commit `feat(stock): devolución al proveedor y casilla con lote`.

### Task 4: Pantallas y e2e
**Files:** web `stock/DocumentoStockPage.tsx` (transferencia: `BotonLotes` de salida; inventario: `GrillaInventarioLotes` con filas por lote, agregar lote, series), `stock/lotes.tsx` (`ModalLotesDevolucion` con fuente `devolvibles-lotes`), `ventas/RemitoDevolucionPage.tsx`, NC de venta con devolución (`GrillaVenta`: botón con lo devolvible del asociado), `compras/DevolucionProveedorPage` en `devolucion-proveedor.tsx`, `FacturaProveedorPage` (NC con casilla: `BotonLotes` de salida); `e2e/lotes-61b.spec.ts` encadenado después de `lotes`; `docs/pendientes.md` (ítem 21 hecho).
**Test:** `apps/web/src/stock/lotes-61b.test.tsx`.
- [ ] Pruebas que fallan (vitest): `cuerpoInventarioLotes` arma los lotes contados (incluye omitidos como 0 solo en la vista); `ModalLotesDevolucion` lista lo devolvible y arma `{ lotes }`; cuerpo de la devolución al proveedor y de la NC de compra con lotes de salida.
- [ ] e2e: transferencia de un artículo con lote entre depósitos y *Lotes y vencimientos* lo muestra en el destino.
- [ ] vitest, `pnpm build`, e2e del proyecto y `npx jest --runInBand test/lotes-` → PASS. Commit `feat(web): lotes en transferencias, inventario y devoluciones`.

Al final: suite completa de la API (dos shards), web y e2e completa sobre base nueva; revisión final.
