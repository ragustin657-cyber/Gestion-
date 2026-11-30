# Entrega 61 — Lotes, números de serie y vencimientos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** control por lote (con vencimiento) y por número de serie en el motor de stock, las entradas (recepción, compra directa, inicial), las salidas (remito, factura de venta, salida manual) y las consultas de lotes, vencimientos y trazabilidad.

**Architecture:** `Lote` y `SaldoLote` nuevos; `MovimientoStock.loteId`. El motor valida y mueve el saldo por lote (`src/stock/lotes/lotes.ts`: alta o reuso de lote, propuesta FEFO, armado de movimientos por lote para un renglón). Cada circuito traduce `lotes`/`series` del renglón a movimientos con `lote` (entrada) o `loteId` (salida). La factura de venta guarda los elegidos en `ComprobanteVentaRenglonLote` y los saca en `alEmitir`.

**Tech Stack:** NestJS 11 + Prisma 6 + Jest; React 19 + Mantine 7 + Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-entrega-61-lotes-series-design.md`

## Global Constraints
- Mensajes exactos de la spec §1–§6 (lote, vencimiento, serie, saldo del lote, vencido, propuesta, suma, 61b).
- Enum `ControlLote` en su propia migración; modelos nuevos en `MODELOS_DE_EMPRESA`; desplegar en gestion, gestion_test y gestion_mig.
- Los artículos con `controlLote = NINGUNO` se comportan igual que hoy: toda la suite actual tiene que seguir pasando sin cambios.
- Un renglón con varios lotes = varios movimientos con el mismo `origenRenglonId`; los lectores por renglón suman.
- Un solo jest a la vez; nunca en paralelo con la e2e.

## Review Focus
1. Anulaciones (recepción, compra, inicial, remito, salida, factura) restauran el saldo por lote; anular una entrada con salidas del lote → 400.
2. Lectores que usaban un solo movimiento por renglón (`alFacturar` de compras con `findFirst` de la recepción, devolución de remito, `vendido`, informes de ventas) con un renglón partido en dos lotes.
3. Suma de `SaldoLote` del depósito = `SaldoStock` del artículo después de cada circuito.
4. Factura de venta: lote consumido entre la prevalidación y el CAE (reasignación con aviso, lote negativo solo con `forzar`).
5. Serie: misma serie en dos renglones del comprobante, re-entrada de una serie en stock, cantidad no entera.

---

### Task 1: Modelo, motor, artículo y propuesta FEFO
**Files:** `prisma/schema.prisma` + migraciones (`ControlLote`; `Articulo.controlLote`, `exigeVencimiento`; `Lote`; `SaldoLote`; `MovimientoStock.loteId`; `ConfigStock.lotesVencidos`; `ComprobanteVentaRenglonLote`), `src/prisma/modelos-empresa.ts`, `src/stock/motor.ts` (`Movimiento.lote`, `loteId`; validaciones §2; saldo por lote; excepción `forzar` §2), create `src/stock/lotes/lotes.ts` (`resolverEntrada(tx, articulo, {codigo, vencimiento})`, `propuesta(tx, {articuloId, depositoId, cantidad, fecha})` → `{ lotes, faltante, disponibles }`, `movimientosSalida(tx, base, renglon{articuloId, cantidad, lotes?, series?}, depositoId)` y `movimientosEntrada(base, renglon{lotes?, series?})`), `src/stock/documentos/documentos.service.ts` (`revertirOrigen` copia `loteId`; 400 si un lote queda negativo), `src/stock/config-stock.service.ts` + DTO (`lotesVencidos`), `src/articulos/*` (marca, reglas §1), `src/stock/stock.controller.ts` (`GET stock/lotes/propuesta`, permiso de ver stock).
**Test:** `apps/api/test/lotes-motor.e2e-spec.ts`.
- [ ] Pruebas que fallan (con documentos INICIAL/SALIDA aún sin lotes, el motor se prueba vía `MotorStock` directo desde la app de prueba, como `stock-motor.e2e-spec.ts`): entrada con lote crea `Lote` y `SaldoLote`; reuso por código; vencimiento distinto → mensaje; lote sin vencimiento toma el de la entrada; exige vencimiento sin fecha → mensaje; salida sin `loteId` → mensaje; salida mayor al saldo del lote → mensaje aun en AVISAR; vencido con BLOQUEAR → 400 y con AVISAR → advertencia; serie: cantidad ≠ 1 → mensaje, serie en stock → mensaje; `forzar` con lote agotado → reasigna con aviso, sin lotes → negativo con aviso; `revertirOrigen` de una entrada consumida → 400; artículo: control sin `controlaStock` → 400, cambio con stock → 400; propuesta FEFO: orden por vencimiento, sin vencimiento al final, vencidos al final con AVISAR y excluidos con BLOQUEAR, `faltante`, `disponibles`.
- [ ] `npx jest --runInBand test/lotes-motor test/stock-motor test/stock-documentos test/articulos test/stock-maestros` → PASS. Commit `feat(stock): lotes y números de serie en el motor`.

### Task 2: Entradas con lote
**Files:** `src/compras/recepciones/dto.ts` + `recepciones.service.ts` y `src/stock/compras-stock.ts` (`alRecibir` parte por lotes; `alFacturar`: valor recibido sumando los movimientos del renglón; renglón directo y fallback de recepción sin stock con lotes), `src/compras/comprobantes/dto.ts` + service (renglón `lotes`/`series`), `src/stock/documentos/dto.ts` + service (INICIAL con lotes; TRANSFERENCIA/INVENTARIO rechazan artículos con control, mensaje §6), mensajes de suma y series repetidas (§3–§4).
**Test:** `apps/api/test/lotes-entradas.e2e-spec.ts`.
- [ ] Pruebas que fallan: recepción de 10 en dos lotes (6 + 4) → dos movimientos, saldos por lote, factura desde la recepción con diferencia de precio reparte bien (valor recibido = suma); sin lotes → `Indique el lote de <código>`; suma distinta → mensaje; series: 3 series con cantidad 3, repetida → mensaje, cantidad no entera → 400; compra directa con lotes; inicial con lotes; anular la recepción restaura; anular con el lote ya consumido → 400; transferencia e inventario de un artículo con lote → mensaje 61b; artículo sin control: sin cambios.
- [ ] `npx jest --runInBand test/lotes-entradas test/stock-compras test/compras-ir test/compras-fc test/stock-documentos` → PASS. Commit `feat(stock): entradas con lote y número de serie`.

### Task 3: Salidas con lote y bloqueos 61b
**Files:** `src/ventas/remitos/dto.ts` + `remitos.service.ts` (renglón `lotes`/`series`; propuesta si faltan), `src/stock/documentos/*` (SALIDA con lotes), `src/ventas/comprobantes/dto.ts` + `comprobantes.service.ts` (guardar `ComprobanteVentaRenglonLote` al guardar, propuesta si faltan), `src/stock/ventas-stock.ts` (`prevalidar` revalida; `alEmitir` saca esos lotes con `forzar`; `vendido` y lectores de la salida del remito suman), bloqueos §6: remito de devolución, NC de venta con devolución, devolución al proveedor, casilla *Devuelve mercadería* de compras.
**Test:** `apps/api/test/lotes-salidas.e2e-spec.ts`.
- [ ] Pruebas que fallan: remito sin lotes toma FEFO (lote que vence antes); remito con lotes elegidos; serie obligatoria; suma distinta → mensaje; sin lotes suficientes → mensaje; vencido con BLOQUEAR → 400; salida manual con lotes; factura de venta directa: guarda los lotes al guardar, los saca al emitir, lote consumido entre guardado y emisión → reasignación con aviso; anular remito y factura restauran; renglón de remito partido en dos lotes facturado y devuelto (artículo sin lote no cambia); cada circuito 61b con artículo con lote → mensaje.
- [ ] `npx jest --runInBand test/lotes-salidas test/ventas-remitos test/stock-ventas test/remitos-devolucion test/ventas-facturar-remitos test/devolucion-proveedor test/facturacion-lotes` → PASS. Commit `feat(stock): salidas con lote y número de serie`.

### Task 4: Consultas y PDF
**Files:** `src/stock/consultas/consultas-stock.service.ts` + controller (`GET stock/lotes`, `GET stock/vencimientos`, `GET stock/lotes/:id/trazabilidad`, `GET stock/series`, columna lote del kardex, exportación), rótulos de documento para trazabilidad (incluye `DEVOLUCION_PROVEEDOR`), PDF del remito y de la factura con lote/serie y vencimiento (`pdf-pedido.ts`, `pdf-venta.ts`).
**Test:** `apps/api/test/lotes-consultas.e2e-spec.ts`.
- [ ] Pruebas que fallan: existencias por lote con días a vencer; vencimientos a 30 días incluye vencidos y ordena; trazabilidad: recepción (proveedor) → remito (cliente) con documento; serie por número; kardex con lote; PDF del remito y de la factura (también desde remito) contienen `Lote L1 (vto. dd/mm/aaaa)` o `Serie S1`.
- [ ] `npx jest --runInBand test/lotes-consultas test/stock-consultas` → PASS. Commit `feat(stock): consultas de lotes, vencimientos y trazabilidad`.

### Task 5: Pantallas y e2e
**Files:** web `paginas/ArticulosPage.tsx` (Control de lote, Exige vencimiento), create `stock/lotes.tsx` (`ModalLotesEntrada`, `ModalLotesSalida` con la propuesta, `resumenLotes(r)`, páginas `LotesVencimientosPage` y `TrazabilidadPage`), recepción, factura de compra, stock inicial/salida (`DocumentoStockPage.tsx`), remito y factura de venta (botón *Lotes* en renglones con control), `stock/ConfigStockPage.tsx` (*Lotes vencidos*), kardex (columna), menú y rutas; `e2e/lotes.spec.ts` encadenado después de `devolucion-proveedor` y en el `testIgnore` de `general`; `docs/pendientes.md` (ítem 21: hecho en parte; queda la 61b).
**Test:** `apps/web/src/stock/lotes.test.tsx`.
- [ ] Pruebas que fallan (vitest): `resumenLotes` (`L1 × 6 · L2 × 4`, series); `ModalLotesEntrada` suma y avisa si no coincide; `ModalLotesSalida` carga la propuesta y marca vencidos; menú con *Lotes y vencimientos* y *Trazabilidad*.
- [ ] e2e: artículo con lote → stock inicial con lote → salida manual con la propuesta → *Lotes y vencimientos* muestra el saldo.
- [ ] vitest, `pnpm build`, e2e del proyecto y `npx jest --runInBand test/lotes-` → PASS. Commit `feat(web): lotes, números de serie y vencimientos`.

Al final: suite completa de la API (dos shards), web y e2e completa sobre base nueva; revisión final.
