# Entrega 65: pagos masivos y archivo bancario — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Juntar órdenes de pago aprobadas en un lote, generar el archivo de transferencias con un formato configurable por cuenta bancaria y confirmar el lote (pagadas y rechazadas).

**Architecture:** Módulo nuevo `apps/api/src/pagos/lotes` (lotes y formato de archivo). El escritor de la E48 se extiende con modo separado y fecha `DDMMAAAA`. `PagoService.pagar` se parte en un `pagarEnTx` reutilizable que, en modo lote, usa las retenciones guardadas. Web: pestaña nueva en Tesorería y tres pantallas en Pagos.

**Tech Stack:** NestJS 11, Prisma 6, PostgreSQL, zod, Jest/supertest; React 19, Mantine 7, TanStack Query, Vitest; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-entrega-65-pagos-masivos-design.md`

## Global Constraints

- Mensajes en castellano, con el estilo de los existentes.
- Cada comportamiento con una prueba que falla primero (API jest+supertest, web vitest, un recorrido Playwright).
- Una sola migración: `Tercero.cbu`, `Tercero.alias`, `EstadoOP.ENVIADA_BANCO`, `FormatoPagoBanco`, `LotePago`, `LotePagoOrden`; se aplica a `gestion`, `gestion_test`, `gestion_mig`. Modelos nuevos en `src/prisma/modelos-empresa.ts`; `LotePago` en la unión de `bloquear` (`src/compras/comun.ts`).
- Orden de bloqueo: lote → órdenes (por id) → terceros (por id) → lo que ya bloquea el pago.
- El lote solo admite cuentas bancarias activas en ARS con formato configurado; un solo medio `TRANSFERENCIA` por orden.
- Permisos: lotes con `pago.ejecutar` (generar, confirmar, anular, consultar); formatos con `tesoreria.maestros.editar`.
- Archivo latin1 con CRLF (`archivo()` del escritor). Nombre `pagos-<numero>-<AAAAMMDD>.<extension>`.
- Al confirmar no se recalculan retenciones. Las que salen del lote (rechazadas o lote anulado) se recalculan a `op.fecha`, `fechaPago` vuelve a null.
- Para el acumulado de Ganancias, `ENVIADA_BANCO` cuenta como `PAGADA` en su `fechaPago`.
- Pruebas jest de a una (nunca en paralelo).

## Review Focus

1. **Dos órdenes del mismo proveedor en un lote con Ganancias:** la segunda ve a la primera en el acumulado (no se descuenta dos veces el mínimo) y el lote se confirma sin error → Task 5, `mismo proveedor dos órdenes`.
2. **Pago individual a un proveedor con orden en un lote pendiente:** el acumulado incluye la enviada; la orden del lote no se puede pagar ni anular sola ("La orden está en el lote de pago N") → Task 4.
3. **Orden cambiada entre la lista y la generación** (otra persona la anuló o la pagó): 409 por versión o 400 por estado, sin lote a medias → Task 5, `orden modificada al generar`.
4. **Formato que no entra** (importe más largo que el campo): 400 que nombra campo y registro, nada guardado, órdenes siguen *Aprobadas* → Task 5, `formato con desborde`.
5. **Confirmar o anular dos veces / un lote ya confirmado:** 409 por versión o 400 "El lote no está generado" → Task 5.

---

### Task 1: Migración, CBU y alias del proveedor

**Files:**
- Modify: `apps/api/prisma/schema.prisma`, `apps/api/src/prisma/modelos-empresa.ts`, `apps/api/src/compras/comun.ts` (unión de `bloquear`: `'LotePago'`), `apps/api/src/terceros/dto.ts`
- Create: `apps/api/prisma/migrations/20270103090000_pagos_masivos/migration.sql`
- Test: `apps/api/test/pagos-masivos.e2e-spec.ts` (describe `'CBU del proveedor'`)

**Interfaces:**
- Produces (schema):
  - `Tercero.cbu String?`, `Tercero.alias String?`
  - `enum EstadoOP { … APROBADA ENVIADA_BANCO PAGADA … }`
  - `enum TipoFormatoPago { ANCHO_FIJO SEPARADO }`, `enum EstadoLotePago { GENERADO CONFIRMADO ANULADO }`, `enum ResultadoLotePago { PAGADA RECHAZADA }`
  - `FormatoPagoBanco { id, empresaId, cuentaBancariaId @unique, tipo TipoFormatoPago, separador String?, extension String, cabecera Json, detalle Json, pie Json }`
  - `LotePago { id, empresaId, numero Int, cuentaBancariaId, fechaPago Date, estado EstadoLotePago @default(GENERADO), cantidad Int, total Decimal(18,2), nombreArchivo String, archivo Bytes, creadoPor, creadoEn, confirmadoPor?, confirmadoEn?, motivoAnulacion?, version Int @default(0), ordenes LotePagoOrden[]; @@unique([empresaId, numero]) }`
  - `LotePagoOrden { id, empresaId, lotePagoId, ordenPagoId, importe Decimal(18,2), cbu, cuit, razonSocial, resultado ResultadoLotePago?, motivoRechazo String?; @@index([ordenPagoId]) }`

- [ ] **Step 1: Test RED** — en `pagos-masivos.e2e-spec.ts`:
  - `PATCH /api/terceros/:id` con `cbu: '2850590940090418135201'` (válido) y `alias: 'PROVEEDOR.PAGOS'` → 200 y `GET` los devuelve.
  - `cbu: '2850590940090418135202'` → 400 con mensaje `El CBU no es válido`.
  - `alias: 'ab'` → 400.
- [ ] **Step 2:** `cd apps/api && npx jest test/pagos-masivos.e2e-spec.ts -t "CBU"` → FAIL.
- [ ] **Step 3:** Schema + migración generada con `prisma migrate diff` (ver comando de la convención del repo), deploy a las tres bases, `npx prisma generate`. DTO de tercero: `cbu` con `validarCbu` de `@gestion/shared` (espacios fuera, `''`→null, mensaje `El CBU no es válido`), `alias` `/^[A-Za-z0-9.-]{6,20}$/` mensaje `El alias debe tener de 6 a 20 letras, números, puntos o guiones`.
- [ ] **Step 4:** Mismo comando → PASS; `npx tsc --noEmit -p .` limpio.
- [ ] **Step 5:** Commit `feat(pagos): CBU y alias del proveedor y modelos de lotes de pago`.

### Task 2: Escritor separado y armado del archivo de pagos

**Files:**
- Modify: `apps/api/src/impuestos/formato/campos.ts` (FECHA admite `'DDMMAAAA'`), `apps/api/src/impuestos/formato/escritor.ts`
- Create: `apps/api/src/pagos/lotes/formato-pago.ts`
- Test: `apps/api/src/impuestos/formato/escritor.spec.ts` (agregar), `apps/api/src/pagos/lotes/formato-pago.spec.ts`

**Interfaces:**
- Produces (`escritor.ts`):
  - `lineaSeparada(campos: CampoSeparado[], valores: Record<string, Valor>, separador: string, registro?: number): { texto: string; advertencias: string[] }` donde `CampoSeparado = Omit<Campo,'largo'> & { largo?: number }`.
  - La lógica por campo de `linea` se extrae a una función interna compartida; `linea` no cambia de comportamiento (sus pruebas existentes siguen verdes).
- Produces (`formato-pago.ts`):
  - `type DatoCabecera = 'CUIT_EMPRESA'|'RAZON_SOCIAL_EMPRESA'|'CBU_ORIGEN'|'CUENTA_ORIGEN'|'FECHA_PAGO'|'NUMERO_LOTE'|'CANTIDAD'|'IMPORTE_TOTAL'|'FECHA_GENERACION'|'FIJO'`
  - `type DatoDetalle = 'NUMERO_REGISTRO'|'CUIT_PROVEEDOR'|'RAZON_SOCIAL_PROVEEDOR'|'CBU_PROVEEDOR'|'ALIAS_PROVEEDOR'|'IMPORTE'|'NUMERO_OP'|'REFERENCIA'|'FECHA_PAGO'|'EMAIL_PROVEEDOR'|'FIJO'`
  - `interface CampoFormato { dato: string; tipo: 'NUM'|'TXT'|'IMPORTE'|'FECHA'|'FIJO'; largo?: number; formato?: 'AAAAMMDD'|'DD/MM/AAAA'|'DDMMAAAA'; decimales?: number; separadorDecimal?: ''|','|'.'; valor?: string }`
  - `interface FormatoPago { tipo: 'ANCHO_FIJO'|'SEPARADO'; separador: string|null; extension: 'txt'|'csv'; cabecera: CampoFormato[]; detalle: CampoFormato[]; pie: CampoFormato[] }`
  - `esquemaFormatoPago` (zod): en `ANCHO_FIJO` todo campo con `largo` ≥1; `SEPARADO` exige `separador ∈ [';', ',', '|', '\t']`; `detalle` con al menos un campo; `dato` debe pertenecer a la sección (cabecera/pie → DatoCabecera, detalle → DatoDetalle); `FIJO` exige `valor`.
  - `interface DatosArchivo { empresa: { cuit; razonSocial }; cuenta: { cbu; numero }; fechaPago: Date; numeroLote: number; generado: Date; renglones: { cuit; razonSocial; cbu; alias: string|null; email: string|null; importe: string; numeroOp: number }[] }`
  - `armarArchivo(f: FormatoPago, d: DatosArchivo): { contenido: Buffer; advertencias: string[] }` — ErrorFormato se propaga; REFERENCIA = `0001-${String(numeroOp).padStart(8,'0')}`; IMPORTE_TOTAL = suma de importes; CANTIDAD = renglones.length; cabecera/pie omitidos si vacíos.
  - `FORMATO_EJEMPLO: FormatoPago` — ancho fijo, extensión txt: cabecera `FIJO 'H'(1)`, `CUIT_EMPRESA NUM(11)`, `CBU_ORIGEN NUM(22)`, `FECHA_PAGO FECHA AAAAMMDD(8)`, `NUMERO_LOTE NUM(6)`; detalle `FIJO 'D'(1)`, `NUMERO_REGISTRO NUM(6)`, `CBU_PROVEEDOR NUM(22)`, `CUIT_PROVEEDOR NUM(11)`, `RAZON_SOCIAL_PROVEEDOR TXT(30)`, `IMPORTE IMPORTE(15, separador '', 2 dec)`, `REFERENCIA TXT(13)`; pie `FIJO 'T'(1)`, `CANTIDAD NUM(6)`, `IMPORTE_TOTAL IMPORTE(17, '', 2)`.
  - `DATOS_EJEMPLO: DatosArchivo` — dos órdenes inventadas (para la vista previa).

- [ ] **Step 1: Tests RED**
  - `escritor.spec.ts`: `lineaSeparada([{nombre:'a',tipo:'TXT'},{nombre:'b',tipo:'IMPORTE',separador:',',decimales:2},{nombre:'c',tipo:'FECHA',formato:'DDMMAAAA'}], {a:'Pérez; SA', b:'1234.5', c:'2026-12-05'}, ';')` → `'Perez  SA;1234,50;05122026'`. Con `largo: 5` en `a` → recorta a `'Perez'` y advertencia. `linea` con FECHA `DDMMAAAA` → `'05122026'`.
  - `formato-pago.spec.ts`: `armarArchivo(FORMATO_EJEMPLO, DATOS_EJEMPLO)` → 4 líneas latin1 con CRLF, cada línea de detalle mide 98, el pie tiene `000002` y la suma; un importe `'99999999999999.99'` con IMPORTE(15) lanza `ErrorFormato` con `del registro 1`. `esquemaFormatoPago` rechaza `CBU_PROVEEDOR` en la cabecera y ancho fijo sin largo.
- [ ] **Step 2:** `npx jest src/impuestos/formato src/pagos/lotes/formato-pago.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS (incluidas las pruebas previas de `escritor.spec.ts` y `formatos.spec.ts`).
- [ ] **Step 5:** Commit `feat(pagos): escritor separado y armado del archivo de pagos`.

### Task 3: API de formatos de archivo de pago

**Files:**
- Create: `apps/api/src/pagos/lotes/formatos-pago.controller.ts`, `apps/api/src/pagos/lotes/formatos-pago.service.ts`, `apps/api/src/pagos/lotes/lotes.module.ts` (registrado en el módulo de pagos o `app.module`)
- Test: `apps/api/test/pagos-masivos.e2e-spec.ts` (describe `'formatos de pago'`)

**Interfaces:**
- Produces (rutas bajo `/api/tesoreria/formatos-pago`, clase con `@RequierePermiso('tesoreria.maestros.editar')`):
  - `GET /` (`@RequierePermiso()`) → `{ cuentaBancariaId, cuenta: string, formato: FormatoPago }[]`
  - `GET /ejemplo` (`@RequierePermiso()`) → `FormatoPago` (`FORMATO_EJEMPLO`)
  - `PUT /:cuentaBancariaId` body `FormatoPago` → upsert, devuelve el formato.
  - `POST /vista-previa` body `FormatoPago` → `{ texto: string; advertencias: string[] }` (`armarArchivo(f, DATOS_EJEMPLO)` decodificado latin1); `ErrorFormato` → 400 con su mensaje.
- `FormatosPagoService.obtener(tx, cuentaBancariaId): Promise<FormatoPago | null>` (lo usa Task 5).

- [ ] **Step 1: Test RED** — PUT con `FORMATO_EJEMPLO` sobre `p.ars.id` → 200, GET lista lo trae; PUT para cuenta de otra empresa o inexistente → 404 `Cuenta bancaria no encontrada`; PUT de ancho fijo sin largo → 400; vista previa con IMPORTE(3) → 400 que contiene `IMPORTE`; usuario sin `tesoreria.maestros.editar` → 403 en PUT.
- [ ] **Step 2:** `npx jest test/pagos-masivos.e2e-spec.ts -t "formatos de pago"` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(pagos): formatos de archivo de pago por cuenta bancaria`.

### Task 4: Estado *Enviada al banco* en el circuito de órdenes

**Files:**
- Modify: `apps/api/src/pagos/ordenes/pago.service.ts`, `ordenes-pago.service.ts`, `anulacion.service.ts`, `apps/api/src/pagos/retenciones/retenciones.service.ts`, `apps/api/src/finanzas/flujo.service.ts`, `apps/api/src/pagos/consultas/consultas-pagos.service.ts`
- Test: `apps/api/test/pagos-masivos.e2e-spec.ts` (describe `'orden enviada al banco'`)

**Interfaces:**
- Produces:
  - `PagoService.pagarEnTx(tx: TxEmpresa, id: string, version: number, fechaPago: Date, medios: MedioPago[], opciones?: { lote?: boolean }): Promise<void>` — el cuerpo actual de `pagar`; `pagar` lo envuelve en `tenant.transaccion` y devuelve `obtener`. Con `lote: true`: exige estado `ENVIADA_BANCO` (si no, 400 `La orden no está enviada al banco`), no recalcula ni guarda retenciones (usa `op.totalRetenciones`/`netoPagar` y las filas guardadas para certificados y asiento).
  - `OrdenesPagoService.loteEnCurso(tx, opId): Promise<{ id: string; numero: number } | null>` — lote `GENERADO` que contiene la orden.
  - `OrdenesPagoService.verificarFueraDeLote(tx, opId)` — si `loteEnCurso` → 400 `La orden está en el lote de pago N`. Se llama al principio de `pagar` (individual), `modificar`, `rechazar`, `anularNoPagada` y `AnulacionPagoService.anular`.
  - `OrdenesPagoService.volverAAprobada(tx, opId)` — recalcula retenciones a `op.fecha`, `guardarRetenciones`, y actualiza `{ estado: 'APROBADA', fechaPago: null, totalRetenciones, netoPagar, version: +1 }`.
  - `obtener` agrega `lote: { id, numero, estado } | null` (el último lote no anulado cuyo renglón no fue rechazado).
  - `ESTADOS_ABIERTOS` incluye `'ENVIADA_BANCO'`.
  - `acumuladoGanancias`: `estado: { in: ['PAGADA', 'ENVIADA_BANCO'] }`.
  - Flujo de fondos y pagos a realizar: `estado: { in: ['APROBADA', 'ENVIADA_BANCO'] }`; para la enviada, la fecha es `fechaPago`.

- [ ] **Step 1: Tests RED** (con una orden puesta a mano en `ENVIADA_BANCO` dentro de un `LotePago` GENERADO creado con prisma, `fechaPago` 2026-11-15):
  - pagar individual → 400 `La orden está en el lote de pago 1`; anular → mismo 400.
  - con régimen 94: otra orden aprobada del mismo proveedor, `GET /api/pagos/ordenes/:id/retenciones?fechaPago=2026-11-20` → la retención de Ganancias tiene en cuenta la base de la enviada (valor esperado calculado con el acumulado; comparar contra el mismo cálculo con la enviada en `PAGADA`).
  - la factura imputada en la enviada no se puede volver a imputar completa en una OP nueva (comprometido).
  - `GET /api/pagos/consultas/a-realizar` (ruta real del servicio) incluye la enviada.
- [ ] **Step 2:** `npx jest test/pagos-masivos.e2e-spec.ts -t "enviada al banco"` → FAIL.
- [ ] **Step 3:** Implementar. Correr también `npx jest test/pagos-pago.e2e-spec.ts test/pagos-anulacion.e2e-spec.ts` (de a uno) para confirmar que el pago individual no cambió.
- [ ] **Step 4:** Los tres comandos → PASS.
- [ ] **Step 5:** Commit `feat(pagos): estado enviada al banco y pago reutilizable`.

### Task 5: Lotes de pago (API)

**Files:**
- Create: `apps/api/src/pagos/lotes/lotes.controller.ts`, `lotes.service.ts`, `dto.ts`
- Test: `apps/api/test/pagos-masivos.e2e-spec.ts` (describe `'lotes de pago'`)

**Interfaces:**
- Consumes: `armarArchivo`, `FormatosPagoService.obtener` (Tasks 2–3); `pagarEnTx`, `volverAAprobada`, `calcularRetenciones`, `guardarRetenciones` (Task 4).
- Produces (rutas bajo `/api/pagos/lotes`, `@RequierePermiso('pago.ejecutar')`):
  - `GET /candidatas?cuentaBancariaId&fechaPago` → `{ id, numero, version, proveedor, cbu: string|null, totalCancelarPesos, totalRetenciones, netoPagar, motivo: string|null }[]` — órdenes `APROBADA`, retenciones con `previsualizarRetenciones` a `fechaPago` (estimadas, sin acumular entre ellas), `motivo: 'El proveedor no tiene CBU'` si falta.
  - `POST /` body `{ cuentaBancariaId, fechaPago, ordenes: { id, version }[] (≥1, sin repetidos) }` → `{ lote, advertencias }`.
    - Cuenta: activa, ARS (`El lote solo admite cuentas en pesos`), con formato (`La cuenta no tiene formato de archivo de pago`).
    - Bloqueo: órdenes por id, luego sus terceros por id. Cada una `APROBADA` (400 `La orden 0001-… no está aprobada`), versión (409), proveedor con CBU (400 `El proveedor X no tiene CBU`).
    - Por número de orden ascendente: `calcularRetenciones(tx, id, fechaPago)` + `guardarRetenciones`; `netoPagar ≤ 0` → 400 `La orden 0001-… no tiene importe a transferir`; actualizar a `ENVIADA_BANCO`, `fechaPago`, totales, versión +1.
    - Número con `numeracion.siguiente(tx, 'LOTE-PAGO', 0)`; `armarArchivo` (ErrorFormato → 400 con su mensaje, rollback); guardar lote, renglones con copia de CBU, CUIT, razón social e importe.
  - `GET /` → lista `{ id, numero, cuenta, fechaPago, cantidad, total, estado }` ordenada por número desc.
  - `GET /:id` → lote con renglones `{ ordenPagoId, numeroOp, razonSocial, cbu, importe, resultado, motivoRechazo }`.
  - `GET /:id/archivo` → el `archivo` guardado, `Content-Disposition` con `nombreArchivo`.
  - `POST /:id/confirmar` body `{ version, rechazadas: { ordenPagoId, motivo }[] }` → lote. Bloquea el lote; estado `GENERADO` (400 `El lote no está generado`), versión (409); cada rechazada pertenece al lote (400) y tiene motivo. Bloquea órdenes y terceros como al generar. Pagadas: `pagarEnTx(tx, id, op.version, lote.fechaPago, [{ tipo:'TRANSFERENCIA', monedaCodigo:'ARS', importe: renglon.importe, cuentaBancariaId, referencia: 'Lote de pago N' }], { lote: true })`. Rechazadas: `volverAAprobada`. Renglones con `resultado`; lote `CONFIRMADO`, `confirmadoPor/En`, versión +1. Auditoría.
  - `POST /:id/anular` body `{ version, motivo }` → todas `volverAAprobada`; lote `ANULADO` con motivo.

- [ ] **Step 1: Tests RED** (helper local: formato ejemplo en `p.ars`, proveedor con CBU, `p.opAprobada`):
  - **generar y confirmar:** dos órdenes de proveedores distintos → archivo con 4 líneas, detalle con CBU e importe; órdenes `ENVIADA_BANCO`; `GET archivo` idéntico byte a byte; confirmar con una rechazada → la pagada `PAGADA` con un medio TRANSFERENCIA, movimiento de tesorería y asiento; la rechazada `APROBADA`, `fechaPago` null y con retenciones recalculadas; renglones con resultado.
  - **mismo proveedor dos órdenes** (régimen 94, dos facturas de 100.000 netos): la suma de las dos retenciones de Ganancias del lote es igual a la de una sola orden que imputa las dos facturas; confirmar → 200 y retenciones iguales a las guardadas al generar.
  - **orden modificada al generar:** versión vieja → 409 y ningún `LotePago` creado; orden ya pagada → 400.
  - **formato con desborde:** formato con IMPORTE(3) → 400 con `IMPORTE` y `registro 1`; órdenes siguen `APROBADA`, cero lotes.
  - **sin CBU** → 400 `El proveedor … no tiene CBU`; candidatas muestra el motivo.
  - **cuenta USD** → 400 `El lote solo admite cuentas en pesos`.
  - **anular lote** → órdenes `APROBADA`; confirmar después → 400 `El lote no está generado`; confirmar dos veces con la misma versión → 409.
  - **permiso:** usuario sin `pago.ejecutar` → 403 en POST.
- [ ] **Step 2:** `npx jest test/pagos-masivos.e2e-spec.ts -t "lotes de pago"` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npx jest test/pagos-masivos.e2e-spec.ts` → PASS.
- [ ] **Step 5:** Commit `feat(pagos): lotes de pago con archivo bancario`.

### Task 6: Web — tercero, estado y detalle de la orden

**Files:**
- Modify: `apps/web/src/paginas/TercerosPage.tsx` (campos CBU y alias en la sección de pago/datos), `apps/web/src/pagos/tipos.ts` (`ENVIADA_BANCO: { etiqueta: 'Enviada al banco', color: 'grape' }`, tipo `lote`), `apps/web/src/pagos/DetalleOrdenPago.tsx` (línea `Lote de pago N` con enlace a `/pagos/lotes/:id`)
- Test: `apps/web/src/pagos/pagos-masivos.test.tsx` (describe `'orden y tercero'`)

- [ ] **Step 1: Test RED** — detalle de una orden `ENVIADA_BANCO` con `lote: { id, numero: 3 }` muestra `Enviada al banco` y `Lote de pago 3`, y no muestra botones `Pagar` ni `Anular`; el formulario de tercero envía `cbu` y `alias`.
- [ ] **Step 2:** `cd apps/web && npx vitest run src/pagos/pagos-masivos.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(web): CBU del proveedor y orden enviada al banco`.

### Task 7: Web — formatos de archivo de pago

**Files:**
- Create: `apps/web/src/tesoreria/FormatosPago.tsx`
- Modify: `apps/web/src/paginas/TesoreriaPage.tsx` (pestaña `Formatos de archivo de pago`)
- Test: `apps/web/src/tesoreria/formatos-pago.test.tsx`

- [ ] **Step 1: Test RED** — elegir cuenta, "Cargar ejemplo genérico" (GET `/tesoreria/formatos-pago/ejemplo`) llena las tres tablas; "Vista previa" hace POST y muestra el texto en un bloque monoespaciado; con tipo `Separado` aparece el selector de separador y el largo deja de ser obligatorio; "Guardar" hace PUT a `/tesoreria/formatos-pago/:cuentaId`.
- [ ] **Step 2:** `npx vitest run src/tesoreria/formatos-pago.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar: cada sección es una tabla de campos (dato, tipo, largo, formato/decimales/separador/valor según tipo) con agregar, quitar, subir y bajar.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(web): formatos de archivo de pago`.

### Task 8: Web — pagos masivos

**Files:**
- Create: `apps/web/src/pagos/LotesPagoPage.tsx` (exporta `LotesPagoPage`, `NuevoLotePage`, `LotePagoPage`)
- Modify: `apps/web/src/paginas/rutas.tsx` (`/pagos/lotes`, `/pagos/lotes/nuevo`, `/pagos/lotes/:id`), `apps/web/src/layout/menu.ts` (`{ titulo: 'Pagos masivos', ruta: '/pagos/lotes', permiso: 'pago.ejecutar' }`)
- Test: `apps/web/src/pagos/pagos-masivos.test.tsx` (describe `'lotes'`)

- [ ] **Step 1: Test RED**
  - nuevo lote: con cuenta y fecha pide `candidatas`; la orden con `motivo` aparece deshabilitada con el texto; marcar dos muestra `Seleccionadas: 2` y el neto total; "Generar archivo" hace POST con `{ id, version }` y navega al detalle.
  - detalle `GENERADO`: botones `Bajar archivo`, `Confirmar`, `Anular`; en la confirmación, pasar una a rechazada exige motivo y el POST lleva `rechazadas: [{ ordenPagoId, motivo }]`.
  - detalle `CONFIRMADO`: sin botones de acción, con la columna de resultado.
- [ ] **Step 2:** `npx vitest run src/pagos/pagos-masivos.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar (descarga del archivo con el helper de descargas que ya usa la web para archivos de impuestos).
- [ ] **Step 4:** PASS; `cd apps/web && npx tsc --noEmit -p .` limpio.
- [ ] **Step 5:** Commit `feat(web): pagos masivos`.

### Task 9: Recorrido e2e y documentación

**Files:**
- Create: `e2e/pagos-masivos.spec.ts`
- Modify: `e2e/playwright.config.ts` (proyecto `pagos-masivos` con `dependencies: ['produccion']`, y en el `testIgnore` de `general`), `docs/pendientes.md` (ítem 25 hecho; pendiente nuevo: formatos reales de bancos y lectura de la respuesta del banco)

- [ ] **Step 1:** Recorrido: por API (`apiDesde`) crear proveedor con CBU, factura y OP aprobada; en pantalla, cargar el ejemplo en el formato de la cuenta y guardar; Pagos masivos → Nuevo lote → marcar la orden → Generar; ver `Generado`; Confirmar; la orden aparece `Pagada` en su detalle.
- [ ] **Step 2:** Base nueva y `npx playwright test --trace off --project pagos-masivos --no-deps` → PASS (primero falla si el menú o la pantalla no existen).
- [ ] **Step 3:** Commit `test(e2e): pagos masivos` y `docs: pendientes, pagos masivos`.
