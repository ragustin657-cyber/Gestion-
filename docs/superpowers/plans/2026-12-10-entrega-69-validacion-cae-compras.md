# Entrega 69 — Validación del CAE de compras contra ARCA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guardar el código de autorización de los comprobantes de compra y constatarlo contra ARCA (WSCDC) al guardar, con reintento y corrección a mano.

**Architecture:** Columnas nuevas en `ComprobanteCompra`; cliente WSCDC (real y simulado) en `apps/api/src/arca` creado por `ConfigArcaService`; `VerificacionArcaService` en compras que consulta fuera de la transacción del alta y guarda el estado; pantalla de carga, lista y detalle en la web.

**Tech Stack:** NestJS 11, Prisma 6, PostgreSQL, zod, React 19 + Mantine 7 + TanStack Query, Jest, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-entrega-69-validacion-cae-compras-design.md`

## Global Constraints

- Estados: `VERIFICADO | OBSERVADO | SIN_VERIFICAR`; null = no corresponde o nunca verificado.
- Modo: `CAE | CAEA | CAI`; código de 14 dígitos: "El código de autorización tiene 14 dígitos".
- Sin código: `SIN_VERIFICAR`, "Falta el código de autorización".
- Simulado sin respuesta cargada: `SIN_VERIFICAR`, "Ambiente simulado: no se consultó a ARCA".
- Sin `Resultado`, error de conexión o timeout: `SIN_VERIFICAR`, "ARCA no respondió: <texto>".
- `Resultado` A → VERIFICADO; R u O → OBSERVADO. Textos de ARCA como "(código) mensaje" unidos por " · ".
- Timeout de la consulta: 10 s. La consulta nunca corre dentro de la transacción del alta.
- Endpoints: `POST /compras/comprobantes/:id/verificar-arca` y `PATCH /compras/comprobantes/:id/autorizacion`, permiso `fc.crear`.
- Auditoría `accion: 'VERIFICAR_ARCA'`, `datos: { estado, detalle }`.
- Emparejamiento FCE (`compraDe`): si `verificacionArca` no es null → `SIN_VERIFICAR`, "Cambió a factura de crédito MiPyME: vuelva a verificar".
- URLs WSCDC: homologación `https://wswhomo.afip.gov.ar/WSCDC/service.asmx`, producción `https://servicios1.afip.gov.ar/WSCDC/service.asmx`; servicio WSAA `wscdc`.
- Ningún test llama a ARCA real. Commits con las líneas de atribución de la sesión.

## Review Focus

- ARCA tarda más de 10 s: guardar responde igual con *Sin verificar* (prueba en la Tarea 3 con el simulado "sin conexión").
- Verificar o corregir un comprobante anulado, un ticket o un despacho: 400, sin consulta (Tarea 3).
- Empresa en HOMOLOGACION/PRODUCCION sin certificado: *Sin verificar* con el mensaje del certificado, no un 400 al guardar (Tarea 3).
- Factura en USD: el importe enviado es el total en dólares, no en pesos (Tarea 3, aserción sobre lo consultado en el simulado).
- CUIT del proveedor con guiones: se envía solo con dígitos (Tarea 2 en el XML, Tarea 3 en lo consultado).

---

### Task 1: Datos y carga del código de autorización

**Files:**
- Modify: `apps/api/prisma/schema.prisma`, create migration `apps/api/prisma/migrations/20270110090000_verificacion_cae_compras/migration.sql`
- Modify: `apps/api/src/compras/comprobantes/dto.ts`, `comprobantes.service.ts`
- Test: `apps/api/test/compras-verificacion-arca.e2e-spec.ts` (nuevo)

**Interfaces:**
- Produces: columnas `codigoAutorizacion String?`, `modoAutorizacion ModoAutorizacion?`, `verificacionArca VerificacionArca?`, `verificacionDetalle String?`, `verificadoEn DateTime?`; enums `ModoAutorizacion {CAE CAEA CAI}`, `VerificacionArca {VERIFICADO OBSERVADO SIN_VERIFICAR}`. DTO: `codigoAutorizacion?: string | null`, `modoAutorizacion?: 'CAE'|'CAEA'|'CAI' | null`.

- [ ] **Step 1: Tests (RED)**
  - `E69: la factura guarda el código y el modo de autorización` → POST con `codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAE'` → 201 y el body los trae.
  - `E69: código de 13 dígitos → 400 "El código de autorización tiene 14 dígitos"`.
  - `E69: código sin modo → modo CAE por defecto`.
  - `E69: el ticket no lleva código → 400 "El ticket no lleva código de autorización"`.
- [ ] **Step 2:** `npx jest --runInBand test/compras-verificacion-arca.e2e-spec.ts` → FAIL.
- [ ] **Step 3:** Esquema, migración (`prisma migrate diff`), DTO (regex `^\d{14}$`; superRefine del ticket; modo por defecto CAE si hay código) y `create` guarda los campos.
- [ ] **Step 4:** Mismo comando → PASS; `npx jest --runInBand test/compras-fc.e2e-spec.ts` → PASS.
- [ ] **Step 5: Commit** `feat(compras): código de autorización del comprobante de compra (E69)`

### Task 2: Cliente WSCDC real y simulado

**Files:**
- Create: `apps/api/src/arca/wscdc.ts`, `wscdc.spec.ts`, `cliente-constatacion.ts`, `arca-simulado-cdc.ts`; fixtures `apps/api/src/arca/fixtures/cdc-aprobado.xml`, `cdc-rechazado.xml`, `cdc-errores.xml`, `cdc-dummy.xml`
- Modify: `apps/api/src/arca/arca-real.ts` (ENDPOINTS `wscdc`, `ArcaRealCdc`), `config-arca.service.ts` (`clienteConstatacion()`, `opcionesReal` acepta `'wscdc'`)

**Interfaces:**
- Produces:
  ```ts
  interface DatosConstatacion { modo: 'CAE'|'CAEA'|'CAI'; cuitEmisor: string; ptoVta: number; cbteTipo: number; numero: number; fecha: string /*YYYYMMDD*/; impTotal: string; codigo: string; docTipoReceptor: number; docNroReceptor: string }
  type ResultadoConstatacion = { resultado: 'A'|'R'|'O'; mensajes: string[] } | { resultado: null; mensajes: string[] };
  interface ClienteConstatacion { constatar(d: DatosConstatacion): Promise<ResultadoConstatacion>; probar(): Promise<{ ok: boolean; detalle: string }> }
  // ArcaSimuladoCdc (solo pruebas): responder(empresaId, clave, r), forzarSinConexion(empresaId, si), consultas(empresaId): DatosConstatacion[], limpiar(empresaId?)
  // clave = `${cuitEmisor}-${cbteTipo}-${ptoVta}-${numero}`
  ```
  `ConfigArcaService.clienteConstatacion(): Promise<ClienteConstatacion>` (400 sin certificado o vencido, como los demás).

- [ ] **Step 1: Tests (RED)** en `wscdc.spec.ts`:
  - `E69: arma ComprobanteConstatar con Auth y CmpReq (CUIT del emisor solo dígitos, fecha YYYYMMDD)` — el XML contiene `<CbteModo>CAE</CbteModo>`, `<CuitEmisor>30712345678</CuitEmisor>`, `<CbteFch>20261107</CbteFch>`, `<ImpTotal>4840.00</ImpTotal>`, `<CodAutorizacion>…`.
  - `E69: lee Resultado A`, `lee Resultado R con observaciones "(código) mensaje"`, `respuesta sin Resultado → resultado null con los errores`.
  - `E69: simulado sin respuesta cargada → resultado null "Ambiente simulado: no se consultó a ARCA"`; `con respuesta cargada la devuelve y registra la consulta`; `sin conexión → ErrorConexionArca`.
- [ ] **Step 2:** `npx jest src/arca/wscdc.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar siguiendo `wsfe.ts`/`ArcaRealFex` (reintento por token inválido, timeout 10 s pasado en `timeoutMs`).
- [ ] **Step 4:** `npx jest src/arca` → PASS.
- [ ] **Step 5: Commit** `feat(arca): cliente de constatación de comprobantes (WSCDC) real y simulado (E69)`

### Task 3: Verificación al guardar, reintento y corrección

**Files:**
- Create: `apps/api/src/compras/comprobantes/verificacion-arca.service.ts`
- Modify: `comprobantes.service.ts` (`crear` verifica después del commit; `listar` filtra `verificacion`), `comprobantes.controller.ts` (dos endpoints), `compras.module.ts`, `apps/api/src/ventas/fce/registro.service.ts` (reset en `compraDe`)
- Test: `apps/api/test/compras-verificacion-arca.e2e-spec.ts`

**Interfaces:**
- Consumes: `ClienteConstatacion`, `ArcaSimuladoCdc`, `codigoCompra(tipo, letra, fce)`.
- Produces: `VerificacionArcaService.verificar(id: string): Promise<void>`; respuesta del comprobante con `codigoAutorizacion`, `modoAutorizacion`, `verificacionArca`, `verificacionDetalle`, `verificadoEn`; filtro `GET /compras/comprobantes?verificacion=VERIFICADO|OBSERVADO|SIN_VERIFICAR`.

- [ ] **Step 1: Tests (RED)** (la empresa de prueba está en SIMULADO; las respuestas se cargan con `ArcaSimuladoCdc.responder`, `limpiar` en `beforeEach`):
  - `E69: con respuesta A queda VERIFICADO al guardar`.
  - `E69: con R queda OBSERVADO con el texto de ARCA`.
  - `E69: sin respuesta cargada queda SIN_VERIFICAR "Ambiente simulado: no se consultó a ARCA"`.
  - `E69: sin código queda SIN_VERIFICAR "Falta el código de autorización" y no consulta`.
  - `E69: sin conexión guarda igual (201) y queda SIN_VERIFICAR "ARCA no respondió: …"`.
  - `E69: HOMOLOGACION sin certificado → 201 y SIN_VERIFICAR con el mensaje del certificado`.
  - `E69: lo consultado lleva CUIT sin guiones, código de comprobante 1 (FA A), total en la moneda (USD 605.00) y receptor 80 + CUIT de la empresa`.
  - `E69: verificar-arca reintenta y pasa a VERIFICADO; audita VERIFICAR_ARCA`.
  - `E69: corregir el código guarda, audita y vuelve a verificar`.
  - `E69: verificar o corregir un anulado, un ticket o un despacho → 400 sin consulta`.
  - `E69: filtro verificacion=OBSERVADO`.
  - `E69: emparejar con una FCE recibida deja SIN_VERIFICAR "Cambió a factura de crédito MiPyME: vuelva a verificar"` (si el arreglo de FCE de las pruebas lo permite; si no, prueba directa de `compraDe`).
- [ ] **Step 2:** `npx jest --runInBand test/compras-verificacion-arca.e2e-spec.ts` → FAIL.
- [ ] **Step 3:** Implementar; `crear` = transacción y después `verificar(id)` envuelto en try/catch, devolviendo `obtener(id)`.
- [ ] **Step 4:** `npx jest --runInBand test/compras-verificacion-arca.e2e-spec.ts test/compras-fc.e2e-spec.ts test/fce-recibidas.e2e-spec.ts test/compras-consultas.e2e-spec.ts` → PASS.
- [ ] **Step 5: Commit** `feat(compras): verificación del CAE contra ARCA al guardar, reintento y corrección (E69)`

### Task 4: Pantallas

**Files:**
- Modify: `apps/web/src/compras/FacturaProveedorPage.tsx` (campo "CAE / CAI" y selector de modo, ocultos en ticket; aviso al guardar), `compras/consultas/ComprobantesCompraPage.tsx` (columna "ARCA" y filtro "Verificación ARCA"), `compras/consultas/DetalleComprobante.tsx` (insignia, detalle, fecha, "Verificar en ARCA", "Corregir CAE" con modal)
- Create: `apps/web/src/compras/VerificacionArca.tsx` (insignia y etiquetas compartidas), `apps/web/src/compras/verificacion-arca-69.test.tsx`

- [ ] **Step 1: Tests (RED)**
  - `E69: la factura manda codigoAutorizacion y modoAutorizacion; en ticket no se muestra el campo`.
  - `E69: al guardar una factura observada la notificación dice "ARCA lo observó"`.
  - `E69: el detalle muestra la insignia y el motivo; "Verificar en ARCA" hace POST verificar-arca`.
  - `E69: "Corregir CAE" hace PATCH autorizacion con el código nuevo`.
  - `E69: la lista pide verificacion=OBSERVADO al elegir el filtro y muestra la columna ARCA`.
- [ ] **Step 2:** `npx vitest run src/compras/verificacion-arca-69.test.tsx` → FAIL.
- [ ] **Step 3:** Implementar. Insignias: Verificado verde, Observado rojo, Sin verificar amarillo.
- [ ] **Step 4:** `npx vitest run` y `npx tsc --noEmit -p .` → PASS.
- [ ] **Step 5: Commit** `feat(web): CAE en la factura de proveedor y verificación ARCA en lista y detalle (E69)`

### Task 5: Punta a punta y pendientes

**Files:**
- Create: `e2e/verificacion-cae.spec.ts`
- Modify: `docs/pendientes.md` (31 hecho)

- [ ] **Step 1:** Spec: el administrador carga una factura directa con CAE; el aviso dice que no se verificó (ambiente simulado); en la lista de comprobantes aparece "Sin verificar"; el detalle muestra "Ambiente simulado: no se consultó a ARCA" y el botón "Verificar en ARCA".
- [ ] **Step 2:** Base e2e nueva y `npx playwright test --trace off` → todas pasan.
- [ ] **Step 3: Commit** `test(e2e): CAE de compras sin verificar en ambiente simulado (E69)` y `docs: pendiente 31 hecho`
