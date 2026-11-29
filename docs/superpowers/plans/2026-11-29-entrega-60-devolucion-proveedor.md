# Entrega 60 — Devolución al proveedor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remito R de devolución al proveedor (stock, asiento de tránsito, traslado y COT), notas de crédito de compra desde devoluciones, cierre de pendientes y la casilla *Devuelve mercadería*.

**Architecture:** La devolución al proveedor es un `Remito` con `tipo: DEVOLUCION_PROVEEDOR` (reusa numeración, traslado/COT de E57, PDF y anulación); un servicio `compras/devoluciones/devoluciones-proveedor.service.ts` crea, anula y cierra; `compras-stock.ts` suma la salida `DEVOLUCION_COMPRA`, el tratamiento de los renglones `origen: DEVOLUCION` de la NC y la casilla.

**Tech Stack:** NestJS 11 + Prisma 6 + Jest; React 19 + Mantine 7 + Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-entrega-60-devolucion-proveedor-design.md`

## Global Constraints
- Mensajes exactos: `El artículo <código> no controla stock: acredítelo con la nota de crédito`, `La devolución tiene notas de crédito: anúlelas primero`, `La devolución es de otro proveedor`, `La cantidad a acreditar (<q>) supera lo pendiente de la devolución (<p>)`, `La mercadería ya salió con la devolución al proveedor`, `Indique el depósito`.
- Permisos: crear/cerrar `fc.crear`, anular `fc.anular`, ver `fc.ver`.
- Concepto contable `MERCADERIA_A_ACREDITAR`; enums nuevos en su propia migración; desplegar en las tres bases.
- Casilla *Devuelve mercadería*: nunca bloquea por stock (forzar), solo avisa.
- Un solo jest a la vez; nunca en paralelo con la e2e.

## Review Focus
1. Ventas no ve las devoluciones al proveedor: consulta de remitos de ventas, pendientes de facturar, devolvibles, reservas, lotes y COT de ventas solo con sus tipos.
2. NC desde devolución con un precio distinto del costo de salida, con parte del stock ya vendido: Mercadería a acreditar queda en cero y la diferencia se reparte.
3. Anular la NC desde devolución: `cantidadAcreditada` vuelve y el asiento se revierte.
4. Devolución cerrada: no se puede anular ni acreditar; sale de pendientes.
5. NC con la casilla y stock insuficiente en modo BLOQUEAR: se registra con aviso.

---

### Task 1: Remito de devolución al proveedor (API)
**Files:** `prisma/schema.prisma` + migraciones (enums: `TipoMovimientoStock.DEVOLUCION_COMPRA`, `TipoRemito.DEVOLUCION_PROVEEDOR`, `OrigenRenglonCompra.DEVOLUCION`, `EstadoRemito.CERRADO`; luego `RemitoRenglon.costoUnitario Decimal(18,6)?`, `importe Decimal(18,2)?`, `ComprobanteCompraRenglon.remitoRenglonId String? @db.Uuid`, `ComprobanteCompra.devuelveMercaderia Boolean @default(false)`), `compras/config/conceptos.ts` (`MERCADERIA_A_ACREDITAR` con un código de activo del plan de ejemplo; elegir uno existente o agregarlo al plan de ejemplo), create `compras/devoluciones/devoluciones-proveedor.service.ts` + controller (`POST/GET /api/compras/devoluciones`, `GET :id`, `GET :id/pdf`, `POST :id/anular`, `POST :id/cerrar`, `GET pendientes-acreditar?terceroId=`), registrar en `compras.module.ts`. Reusa `guardarTraslado` (E57; destino propuesto del proveedor), el pedido del COT y el PDF de remitos (título *Devolución al proveedor*). Ventas: `RemitosService.listar` y demás consultas de ventas excluyen `DEVOLUCION_PROVEEDOR` (sin filtro de tipo).
**Test:** `apps/api/test/devolucion-proveedor.e2e-spec.ts`.
- [ ] Pruebas que fallan: proveedor, artículo con stock 10 a costo 100 → devolución de 3: stock 7, movimiento `DEVOLUCION_COMPRA` costo 100, asiento tránsito D 300 / Mercaderías H 300, renglón `cantidadAAcreditar: 3`, número `R 0001-00000001` de su talonario; artículo sin stock → 400 con el mensaje; pendientes-acreditar con 3 y costo 100; anular → stock 10 y contraasiento; cerrar otra de 2 → asiento tránsito H 200 / CMV D 200, estado `CERRADO`, fuera de pendientes, anular → 400; la consulta de remitos de ventas no la muestra; COT activo y depósito/proveedor en B → `cotEstado: 'SIN_PEDIR'`, pedir → OTORGADO (simulado).
- [ ] `npx jest --runInBand test/devolucion-proveedor test/ventas-remitos test/remitos-devolucion test/cot-arba` → PASS. Commit `feat(compras): remito de devolución al proveedor`.

### Task 2: Nota de crédito de compra desde devoluciones y casilla (API)
**Files:** `compras/comprobantes/dto.ts` (`origen` admite `DEVOLUCION` con `remitoRenglonId`; `devuelveMercaderia`), `compras/comprobantes/comprobantes.service.ts` (validaciones de la spec §3–§4; renglón DEVOLUCION con cuenta `MERCADERIA_A_ACREDITAR`; al confirmar suma `cantidadAcreditada`, al anular resta), `stock/compras-stock.ts` (`alFacturar`: renglones DEVOLUCION → diferencia `importe en pesos − cantidad × costoUnitario` contra `repartir`, dejando tránsito en cero; casilla → salida `DEVOLUCION_COMPRA` al costo promedio con `forzar`, Mercaderías H por el costo de salida y la diferencia con `repartir`; `alAnularFactura` revierte).
**Test:** `apps/api/test/devolucion-proveedor.e2e-spec.ts` (agregar).
- [ ] Pruebas que fallan: devolución de 3 a costo 100; NC con renglón DEVOLUCION por 3 a 120 → `cantidadAcreditada: 3`, cuenta de tránsito saldo 0, diferencia 60 repartida (stock restante 7 de 7 → todo a Mercaderías); con 5 de las 7 vendidas antes → parte a CMV; NC por 4 → 400 `La cantidad a acreditar (4) supera lo pendiente de la devolución (3)`; de otro proveedor → 400; NC con renglón DEVOLUCION y `devuelveMercaderia` → 400; anular la NC → `cantidadAcreditada: 0` y asiento revertido; casilla: NC de 2 a 90 con stock 10 costo 100 → stock 8, salida `DEVOLUCION_COMPRA` costo 100, diferencia −20 repartida; sin depósito → 400 `Indique el depósito`; modo BLOQUEAR con stock 1 y casilla por 2 → 201 con advertencia.
- [ ] `npx jest --runInBand test/devolucion-proveedor test/compras-fc test/stock-compras` (los que existan) → PASS. Commit `feat(compras): notas de crédito desde devoluciones al proveedor`.

### Task 3: Pantallas y e2e
**Files:** web `apps/web/src/compras/DevolucionProveedorPage.tsx` (ruta `/compras/devolucion-proveedor`, menú Compras *Devolución al proveedor* con `fc.crear`: proveedor, punto de venta, depósito, fecha, renglones (artículo, cantidad), `SeccionTraslado` de E57, *Confirmar*, PDF), consulta `apps/web/src/compras/DevolucionesProveedorPage.tsx` (`/compras/devoluciones`, `fc.ver`: número, fecha, proveedor, estado, COT con `AccionesCot`, *Anular*, *Cerrar pendiente*), comprobante de compra (NC): *Agregar desde devoluciones* (modal con pendientes del proveedor) y casilla *Devuelve mercadería*; `e2e/devolucion-proveedor.spec.ts` (encadenado después de `exportacion`, agregado al `testIgnore` de `general`); `docs/pendientes.md` (ítem 24 hecho; §2: verificar si la devolución comparte la serie R).
**Test:** `apps/web/src/compras/devolucion-proveedor.test.tsx`.
- [ ] Pruebas que fallan (vitest): la consulta traduce los estados (*Pendiente de NC*, *Acreditada*, *Cerrada*, *Anulada*); `renglonDeDevolucionProveedor(p)` arma el renglón `origen: 'DEVOLUCION'` con cantidad pendiente y precio del costo de salida; el menú tiene las dos rutas.
- [ ] e2e: devolución al proveedor de un artículo con stock y verla en la consulta *Pendiente de NC*.
- [ ] vitest, `pnpm build`, e2e del proyecto sobre base nueva y `npx jest --runInBand test/devolucion-proveedor` → PASS. Commit `feat(web): devolución al proveedor`.

Al final: suite completa de la API (dos shards), web y e2e sola sobre base nueva; revisión final.
