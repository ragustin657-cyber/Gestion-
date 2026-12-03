# Entrega 64: pulido de stock, lotes y producción — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corregir los 21 menores de las entregas 60 a 63 que afectan al usuario y documentar los 7 restantes.

**Architecture:** Correcciones puntuales sobre el código existente (motor de stock, `lotes.ts`, documentos, compras, informes, producción y sus pantallas). Una sola migración: la columna `motivoCierre` de `OrdenProduccion`, con el traspaso del motivo de las órdenes cerradas.

**Tech Stack:**
- API: NestJS 11, Prisma 6, PostgreSQL, Jest con supertest.
- Web: React 19, Mantine 7, TanStack Query, Vitest.
- E2E: Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-entrega-64-pulido-stock-design.md` (los números "§N" refieren a sus puntos).

## Global Constraints

- **Pruebas:** cada corrección con una prueba que falla primero.
- **Mensajes:** en castellano, con el estilo de los existentes. Los textos exactos van en cada tarea.
- **Sin cambios de importes ni asientos ya registrados.** La única actualización de datos es la del motivo de las órdenes cerradas (§18).
- **Migración:**
  - Se genera con `prisma migrate diff`.
  - Se aplica a `gestion`, `gestion_test` y `gestion_mig`.
  - Después, `npx prisma generate`.
- **Jest:** nunca correr dos jest en paralelo.

## Review Focus

1. Una anulación que revierte un movimiento original **con** lote de un artículo con control sigue funcionando igual (§1 no debe afectarla). La cubre la prueba de §1, con un caso de control.
2. Lotes repetidos en un renglón con cantidades distintas (L×2 y L×1 guardados, se emiten 3 de L): sin aviso (§4).
3. Un inventario de lote sin `cantidadContada` en el renglón (es opcional) no debe fallar con el chequeo de §10.
4. Un filtro de órdenes con estado válido sigue filtrando (§14). Lo cubre la misma prueba.
5. Un usuario solo con `stock.ver` ve las pantallas de producción sin botones de operar, y uno con `stock.operar` los ve (§19).

---

### Task 1: Lotes y series en la API (§1, §2, §4, §5, §6 mensajes, §8, §9, §10, §11)

**Files:**
- Modify:
  - `apps/api/src/stock/motor.ts` (`moverLote`, ~l.213)
  - `apps/api/src/stock/lotes/lotes.ts` (`asignarParaEmitir` ~l.229, mensajes de saldo)
  - `apps/api/src/ventas/comprobantes/comprobantes.service.ts` (`eliminar` ~l.401)
  - `apps/api/src/stock/stock.controller.ts` (l.19)
  - `apps/api/src/compras/comprobantes/dto.ts` (l.47)
  - `apps/api/src/stock/documentos/documentos.service.ts` (`inventariarLotes` ~l.185)
- Test: `apps/api/test/lotes-64.e2e-spec.ts` (nuevo). Usa los escenarios de `lotes-salidas.e2e-spec.ts` (`prepararPedidos`) y `lotes-61b-documentos.e2e-spec.ts` (`prepararStock`).

**Interfaces:**
- Produces: nada que consuman otras tareas.

- [ ] **Step 1: Escribir las pruebas que fallan** en `describe('pulido de lotes (E64)')`:
  - **`'§1 anular un documento anterior al control de lote da un mensaje claro'`:**
    - Artículo sin control: inicial de 5, después una salida manual de 5 (queda en 0). Activar `controlLote: 'LOTE'`.
    - Anular la salida debe dar `[400, 'El documento es anterior al control de lote de ART-1: no se puede anular. Regularice con un inventario.']`.
    - **Caso de control:** otro artículo con lote. Hacer una salida con lote y anularla: debe dar 201.
  - **`'§2 eliminar un borrador borra sus lotes guardados'`:**
    - Borrador de factura con lotes; `DELETE /api/ventas/comprobantes/:id`.
    - `prisma.comprobanteVentaRenglonLote.count({ where: { renglonId } })` debe ser 0.
  - **`'§4 el mismo lote guardado dos veces no da aviso al emitir'`:**
    - Borrador con `lotes: [{ loteId: mar.id, cantidad: 2 }, { loteId: mar.id, cantidad: 1 }]` y cantidad 3.
    - Al emitir, `advertencias` no contiene ningún texto que empiece con `'Se cambió el lote'`.
  - **`'§5 la propuesta de lotes se puede pedir con permiso de ventas'`:**
    - Con `otroUsuario(app, prisma, empresaId, ['venta.emitir'])`, `GET /api/stock/lotes/propuesta?...` debe dar 200.
    - Con `['tercero.ver']` debe dar 403.
  - **`'§6 los mensajes de saldo de una serie dicen número de serie'`:**
    - Artículo SERIE con S1 vendido; una salida de S1 debe dar el mensaje que empieza con `'El número de serie S1 de ART-1 tiene 0'`.
  - **`'§8 NC de compra con un lote vacío da 400'`:**
    - Escenario de `lotes-61b-compras.e2e-spec.ts`: NC con la casilla de devolución y `lotes: [{ cantidad: 1 }]`.
    - Debe dar `[400, 'Indique el lote de ART-1']`.
  - **`'§9 §10 inventario de series mandado como lotes, y cantidad contada contra lotes'`:**
    - SERIE S1, S2 y S3; inventario con `lotes: [{ loteId: s1.id, cantidadContada: 1 }, { codigo: 'S2', cantidadContada: 1 }]` y sin `series`.
    - Debe dar 201 y dejar `{ S1: '1', S2: '1' }`.
    - Un artículo LOTE con `cantidadContada: 9` y lotes que suman 8 debe dar `[400, 'Los lotes de ART-1 suman 8 y el renglón 9']`.
    - Un renglón sin `cantidadContada` y con lotes debe dar 201 (Review Focus 3).
  - **`'§11 serie o lote inexistente se nombran por código'`:**
    - Remito con `series: ['NO-EXISTE']`: el mensaje es `'El número de serie NO-EXISTE de ART-1 no existe'`.
    - Inventario con `loteId` de otro artículo: el mensaje es `'Lote inexistente para ART-1'` y no contiene un uuid (`/[0-9a-f]{8}-/`).
    - La devolución de remito con una serie que no salió en el remito: el mensaje no contiene un uuid.

- [ ] **Step 2: Correr y ver que fallan**

  Run: `cd apps/api && npx jest --runInBand test/lotes-64`

  Expected: fallan §1, §2, §4, §5, §6, §8 y §9/§10. §11 puede pasar: si pasa, queda como prueba de regresión y se anota en el ledger.

- [ ] **Step 3: Implementar.**
  - **§1, en `moverLote`:** si `m.anulaAId` y no hay `m.loteId`, lanzar `BadRequestException(\`El documento es anterior al control de lote de ${art.codigo}: no se puede anular. Regularice con un inventario.\`)`.
  - **§2:** en `eliminar`, antes del `delete`, borrar los `ComprobanteVentaRenglonLote` de los renglones del comprobante (mismo patrón que la línea ~295).
  - **§4:** en `asignarParaEmitir`, sumar `guardados` por `loteId` en un Map, y comparar ese Map con `asignados`, tanto en el tamaño como en cada cantidad.
  - **§5:** cambiar a `@RequiereAlguno('stock.ver', 'stock.operar', 'venta.emitir', 'pedido.gestionar', 'fc.crear')`.
  - **§6:** en los mensajes `El lote ${codigo} de ${art} tiene…` y `…ya tiene salidas…` (motor.ts y `verificarDisponibles`), usar `'El número de serie'` cuando `art.controlLote === 'SERIE'`. Helper sugerido: `nombreLote(art): 'lote' | 'número de serie'`.
  - **§8:** en el zod de `lotes`, agregar `.refine((l) => !!l.loteId || !!l.codigo)`. El mensaje con el código del artículo se arma en el servicio, que ya lanza `Indique el lote de X` cuando falta el código.
  - **§9:** en `inventariarLotes` SERIE, si `r.series == null && r.lotes?.length`, `contados = r.lotes`, cada uno con `cantidadContada` 0 o 1.
  - **§10:** si el renglón trae `cantidadContada`, compararla con la suma de los contados y, si difiere, dar el mensaje de la prueba. Hay que leer `cantidadContada` del renglón: agregarla a la firma de `r`.

- [ ] **Step 4: Correr y ver que pasan**

  Run: `cd apps/api && npx jest --runInBand test/lotes-64 test/lotes- test/facturacion-lotes`

  Expected: PASS.

- [ ] **Step 5: Commit** `fix(stock): pulido de lotes y series (E64)`

---

### Task 2: Lotes en la web y costo en informes (§3, §6 título, §7)

**Files:**
- Modify:
  - `apps/api/src/compras/recepciones/recepciones.service.ts` (`pendientesFacturar`)
  - `apps/web/src/compras/GrillaRenglones.tsx` (l.116-118)
  - `apps/web/src/compras/FacturaProveedorPage.tsx` (donde arma los renglones desde recepción)
  - `apps/api/src/informes/fuentes/ventas.ts` (l.41-42)
- Test:
  - `apps/api/test/lotes-64.e2e-spec.ts`
  - `apps/api/test/informes-ventas.e2e-spec.ts`
  - un test vitest nuevo en `apps/web/src/compras/` (`lotes-64.test.tsx`)

**Interfaces:**
- Produces: `pendientesFacturar` agrega a cada fila `movioStock: boolean` (existe un `movimientoStock` con `origenTipo: 'RECEPCION'`, `origenRenglonId: f.id` y `anulaAId: null`).
- Web: el renglón de la grilla agrega `movioStock?: boolean`.
- Web: helper exportado `muestraLotes(r: { articuloId: string | null; origen?: string | null; movioStock?: boolean }): boolean` en `GrillaRenglones.tsx`. Es verdadero si hay artículo y el renglón no tiene origen, o si el origen es `'RECEPCION'` y la recepción no movió stock.

- [ ] **Step 1: Escribir las pruebas que fallan.**
  - **API `'§3 los pendientes de facturar dicen si la recepción movió stock'`:**
    - Recepción de un artículo sin control de stock: `movioStock: false`. Recepción con stock: `true`.
  - **Vitest de `muestraLotes`:**
    - `{articuloId:'a', origen:null}` → true.
    - `{articuloId:'a', origen:'RECEPCION', movioStock:false}` → true.
    - `{articuloId:'a', origen:'RECEPCION', movioStock:true}` → false.
    - `{articuloId:'a', origen:'OC'}` → false.
    - `{articuloId:null}` → false.
  - **API en `informes-ventas` `'§7 un renglón de remito partido en dos lotes toma el costo ponderado'`:**
    - Lotes a costos distintos: inicial L1 2×10 y una compra o un inicial L2 2×20.
    - Remito de 4 y factura desde el remito: el costo del renglón en el informe de ventas es 60.

- [ ] **Step 2: Correr y ver que fallan**

  Run: `cd apps/api && npx jest --runInBand test/lotes-64 test/informes-ventas` y `cd apps/web && npx vitest run src/compras/lotes-64`

  Expected: FAIL.

- [ ] **Step 3: Implementar.**
  - **§3:**
    - Agregar `movioStock` en `pendientesFacturar`, con una sola consulta `groupBy` o `findMany` para todos los renglones.
    - La página copia `movioStock` al renglón al tomarlo de la recepción.
    - La grilla usa `muestraLotes(r)` en lugar de `!r.origen`.
  - **§6 título:** pasar a `BotonLotes` el código del artículo, `articulos.find(...)?.codigo ?? r.descripcion`, en lugar de `r.descripcion`.
  - **§7:** reemplazar `costoUnitRemito` por un Map de `origenRenglonId` → Σ importe / Σ cantidad (valores absolutos), redondeado a 6 decimales. Pedir también `importe` y `cantidad` en el `select`.

- [ ] **Step 4: Correr y ver que pasan**

  Run: `cd apps/api && npx jest --runInBand test/lotes-64 test/informes-ventas test/lotes-61b-compras` y `cd apps/web && npx vitest run src/compras`

  Expected: PASS.

- [ ] **Step 5: Commit** `fix(compras): lotes en compras desde recepción sin stock y costo ponderado en informes (E64)`

---

### Task 3: Costo por depósito, limpieza y pendientes (§12, §13, §21, "Se documenta")

**Files:**
- Modify:
  - `apps/api/src/stock/consultas/consultas-stock.service.ts` (~l.249)
  - `e2e/costo-deposito.spec.ts`
  - `apps/web/src/stock/comun.ts` (borrar `NOMBRE_MOVIMIENTO`)
  - `docs/pendientes.md`
- Test: `apps/api/test/costo-deposito.e2e-spec.ts`

**Interfaces:**
- Produces: `valuacion(...)` devuelve `depositos: []` con la casilla apagada.

- [ ] **Step 1: Escribir la prueba que falla** `'§12 la apertura por depósito solo con la casilla encendida'`:
  - Con la casilla apagada y stock en un depósito, `GET /api/stock/valuacion` devuelve `depositos: []`.
  - Encendida, devuelve una fila con el depósito.

- [ ] **Step 2: Correr y ver que falla**

  Run: `cd apps/api && npx jest --runInBand test/costo-deposito`

  Expected: FAIL (con la casilla apagada viene una fila).

- [ ] **Step 3: Implementar.**
  - **§12:** calcular `porDeposito` solo si `await this.config.porDeposito(db)`; si no, `[]`.
  - **§13:** al final del test e2e, apagar la casilla por API (`PUT /stock/config` con `costoPorDeposito: false`, mediante un `apiDesde` como el de `lotes.spec.ts`) y verificar el status 200.
  - **§21:** borrar `NOMBRE_MOVIMIENTO`. Verificar con grep que no queda ningún uso.
  - **Pendientes:** agregar los 7 puntos de "Se documenta, sin cambiar" de la spec. Van en la sección 5, o en 1.3 si son temas por construir: el selector de artículos con búsqueda (tope de 200) va en 1.8 Plataforma.

- [ ] **Step 4: Correr y ver que pasan**

  Run: `cd apps/api && npx jest --runInBand test/costo-deposito`; `cd apps/web && npx vitest run src/stock && npx tsc --noEmit -p tsconfig.json`; e2e: base nueva y `npx playwright test --trace off --project costo-deposito --project produccion --no-deps`.

  Expected: PASS. Ojo: si apagar la casilla falla porque la API pide confirmación, seguir ese mismo flujo y anotarlo en el ledger.

- [ ] **Step 5: Commit** `fix(stock): apertura por depósito solo con la casilla y limpieza (E64)`

---

### Task 4: Producción (§14 a §20)

**Files:**
- Modify:
  - `apps/api/prisma/schema.prisma` (`OrdenProduccion.motivoCierre String?`)
  - una migración nueva `apps/api/prisma/migrations/20270102090000_produccion_motivo_cierre/migration.sql`
  - `apps/api/src/produccion/dto.ts`
  - `apps/api/src/produccion/ordenes.service.ts`
  - `apps/api/src/produccion/ordenes.controller.ts`
  - `apps/api/src/produccion/formulas.service.ts`
  - `apps/web/src/produccion/FormulasPage.tsx`
  - `apps/web/src/produccion/OrdenesProduccionPage.tsx`
  - `apps/web/src/produccion/OrdenProduccionPage.tsx`
- Test: `apps/api/test/produccion-64.e2e-spec.ts` (nuevo; reusar el `escenario` de `produccion-partes.e2e-spec.ts`) y `apps/web/src/produccion/produccion.test.tsx`.

**Interfaces:**
- Produces:
  - `OrdenProduccion.motivoCierre: string | null` en la respuesta del detalle.
  - Web: `useAuth().puede('stock.operar')` decide los botones.

- [ ] **Step 1: Escribir las pruebas que fallan** (API):
  - **`'§14 filtros inválidos del listado dan 400'`:**
    - `?estado=toString` → 400.
    - `?articuloId=x` → 400.
    - `?estado=PENDIENTE` → 200, filtrado.
  - **`'§15 un insumo que no está en la orden da error'`:**
    - `terminar(1, { insumos: [{ articuloId: otro.id, cantidad: 1 }] })` debe dar `[400, 'El insumo OTRO no está en la orden']`.
  - **`'§16 decimales'`:**
    - Orden con `cantidad: 1.00001` → `[400, 'Use hasta 4 decimales']`.
    - Renglón con `cantidadPorUnidad: 0.0000001` → `[400, 'Use hasta 6 decimales']`.
    - Fórmula con `cantidadBase: 1000`, insumo de `cantidad: 0.0001` → `[400, 'El insumo INS-A da 0 por unidad: aumente su cantidad o reduzca la cantidad base']`.
  - **`'§17 la cuenta de conversión se valida aunque el costo sea 0'`:**
    - Fórmula con `costoConversion: 0` y una `cuentaConversionId` que es un uuid inexistente → 400 `'Cuenta inexistente'`. Usar el mismo mensaje que ya da el servicio cuando el costo es mayor que 0, si es otro.
  - **`'§18 el motivo de cierre no lo pisa la anulación'`:**
    - Cerrar con 'Fin' y después anular con 'Error' (la orden cerrada sin partes vigentes se puede anular).
    - El detalle debe tener `motivoCierre: 'Fin'` y `motivoAnulacion: 'Error'`.
  - **`'§20 dos altas simultáneas de la misma fórmula'`:**
    - `Promise.all` de dos POST iguales: los status ordenados dan `[201, 400]`, y el 400 dice `'El producto ya tiene fórmula'`.

  Web (vitest):
  - Render de `OrdenProduccionPage` (y `FormulasPage`) con una sesión que solo tiene `stock.ver`: no se ven los botones `Terminar`, `Cerrar`, `Anular` ni `Nueva fórmula`.
  - Con `stock.operar`, se ven.
  - Mockear `api`, como hacen otras pruebas de páginas del proyecto: buscar con `grep -rln "vi.mock('../api/cliente'" apps/web/src`.

- [ ] **Step 2: Correr y ver que fallan**

  Run: `cd apps/api && npx jest --runInBand test/produccion-64` y `cd apps/web && npx vitest run src/produccion`

  Expected: FAIL.

- [ ] **Step 3: Implementar.**
  - **§14:**
    - Validar la query con zod en el controller: `estado` con `z.enum([...])` opcional y `articuloId` con `z.string().uuid()` opcional.
    - En el servicio, `Object.hasOwn(ETIQUETA_ESTADO_ORDEN, q.estado)`.
  - **§15:** en `terminar`, antes de mover, si algún `d.insumos[].articuloId` no es renglón de la orden, lanzar el 400 con el código del artículo (buscarlo con el cliente de la empresa).
  - **§16:**
    - Helper `zDecimales(n: number)` en `dto.ts`: un `refine` que compara `x` con `Number(x.toFixed(n))` y da el mensaje `` `Use hasta ${n} decimales` ``.
    - Aplicarlo con 4 decimales a las cantidades de fórmula y renglones, `cantidadBase`, la cantidad de la orden y la cantidad de terminar y de los insumos. Con 6 decimales, a `cantidadPorUnidad`.
    - Función `porUnidad(cantidad, mermaPct, cantidadBase): Dec` (6 decimales) usada en `formulas.service` (al guardar) y en `ordenes.service` (al crear), con el error de la prueba si da 0.
  - **§17:** en `formulas.service`, validar `cuentaConversionId` siempre que venga (que exista en la empresa y sea imputable), no solo con costo mayor que 0.
  - **§18:**
    - Migración:
      ```sql
      ALTER TABLE "OrdenProduccion" ADD COLUMN "motivoCierre" TEXT;
      UPDATE "OrdenProduccion" SET "motivoCierre" = "motivoAnulacion", "motivoAnulacion" = NULL WHERE "estado" = 'CERRADA';
      ```
    - `cerrar` guarda en `motivoCierre`.
    - La web muestra "Motivo de cierre" y "Motivo de anulación" cuando están.
  - **§19:**
    - `activar` con try/catch y `notifications.show({ color: 'red', message })`.
    - Los botones de operar, envueltos en `puede('stock.operar')`.
  - **§20:** en `formulas.service.crear`, capturar el `Prisma.PrismaClientKnownRequestError` con `code === 'P2002'` y relanzarlo como `BadRequestException('El producto ya tiene fórmula')`.

- [ ] **Step 4: Correr y ver que pasan**

  Run: `cd apps/api && npx jest --runInBand test/produccion-` y `cd apps/web && npx vitest run src/produccion && npx tsc --noEmit -p tsconfig.json`; e2e: base nueva y `npx playwright test --trace off --project produccion --no-deps`.

  Expected: PASS.

- [ ] **Step 5: Commit** `fix(produccion): pulido de producción (E64)`
