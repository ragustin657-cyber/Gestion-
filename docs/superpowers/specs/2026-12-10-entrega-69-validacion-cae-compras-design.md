# Entrega 69 — Validación del CAE de los comprobantes de compra contra ARCA

Pendiente 31 de `docs/pendientes.md`.

## Intención

Que cada factura de proveedor que se carga quede constatada contra ARCA: que el comprobante exista con ese CAE (o CAI), ese emisor, esa fecha y ese total. Sirve para detectar comprobantes apócrifos o mal cargados antes de computar el crédito fiscal y de pagarlos. Hoy las compras ni siquiera guardan el código de autorización.

## Objetivos

- Cargar el código de autorización (CAE, CAEA o CAI) en la factura, nota de débito y nota de crédito de compra.
- Al guardar, consultar a ARCA (servicio de constatación de comprobantes, WSCDC) y dejar el comprobante en uno de tres estados: **Verificado**, **Observado** (con el motivo que da ARCA) o **Sin verificar** (ARCA no respondió, falta el certificado, falta el código).
- Botón "Verificar en ARCA" en el detalle para reintentar, y forma de corregir el código mal tipeado (que vuelve a verificar).
- Filtro y columna por estado de verificación en la lista de comprobantes de compra.

## No objetivos

- No se bloquea nada: un comprobante observado se guarda, se contabiliza y se puede pagar igual (decisión del usuario, opción A).
- No hay pantalla de verificación masiva por período (se descartó; se puede sumar después sin rehacer nada).
- No se verifican los comprobantes cargados antes de esta entrega salvo que alguien les cargue el código.
- No se verifican tickets ni despachos de importación (no tienen CAE consultable por WSCDC).

## Anti-objetivos

- Que la carga de facturas se trabe o falle porque ARCA está caído o lento: guardar siempre funciona; la consulta tiene un tiempo de espera corto y, si falla, queda *Sin verificar*.
- Que la consulta a ARCA corra dentro de la transacción del alta (bloquearía la numeración y los saldos mientras se espera la red).

## Enfoques considerados

1. **Verificar al guardar, con reintento a mano (elegido).** Se ve el problema en el momento de cargar; el botón cubre los reintentos. Costo: guardar tarda algo más si ARCA está lento.
2. Solo verificación masiva por período: carga igual de rápida, pero el error aparece días después.
3. Las dos cosas: más completo, el doble de trabajo; se justifica solo si ARCA falla seguido.

El usuario eligió el 1.

## Diseño

### Datos

En `ComprobanteCompra`:

- `codigoAutorizacion String?` — 14 dígitos.
- `modoAutorizacion` enum `CAE | CAEA | CAI`, nullable (null cuando no hay código).
- `verificacionArca` enum `VERIFICADO | OBSERVADO | SIN_VERIFICAR`, nullable. **Null = no corresponde o no se verificó nunca** (tickets, despachos, comprobantes anteriores a esta entrega).
- `verificacionDetalle String?` — motivo de ARCA (observaciones o errores, "(código) mensaje" separados por " · ") o la razón de *Sin verificar*.
- `verificadoEn DateTime?` — cuándo fue la última consulta (exitosa o no).

Migración: columnas nuevas nulas; los comprobantes existentes quedan con `verificacionArca` null. *(Decisión mía: así el filtro "Sin verificar" no se llena de históricos que no tienen código.)*

### Qué comprobantes se verifican

Factura, nota de débito y nota de crédito de compra con letra A, B, C o M, incluidas las FCE MiPyME (códigos 201…213). El código de comprobante sale de `codigoCompra(tipo, letra, fce)` (`apps/api/src/impuestos/codigos.ts`). Tickets y despachos: `verificacionArca` null, sin código, sin botón.

### Carga

- En la pantalla de factura de proveedor: campo **"CAE / CAI"** (14 dígitos, opcional) y selector de modo con **CAE** por defecto (CAEA y CAI como alternativas). No se muestran para ticket.
- Validación del DTO: si viene código, 14 dígitos exactos ("El código de autorización tiene 14 dígitos"); el modo es obligatorio si viene código (por defecto CAE en la pantalla).
- El código **no es obligatorio**: sin código, el comprobante queda *Sin verificar* con detalle "Falta el código de autorización" y no se consulta a ARCA. *(Decisión mía: obligarlo trabaría la carga de comprobantes viejos o en papel; el estado lo deja a la vista.)*

### Verificación

`VerificacionArcaService` (en compras) con `verificar(id)`:

1. Lee el comprobante (si está anulado o no corresponde, no hace nada / 400 en el endpoint).
2. Sin código → `SIN_VERIFICAR`, "Falta el código de autorización".
3. Pide el cliente de constatación a `ConfigArcaService.clienteConstatacion()` (nuevo; mismo certificado, ticket de WSAA del servicio `wscdc`). Si no hay certificado o está vencido → `SIN_VERIFICAR` con ese mensaje.
4. Consulta `ComprobanteConstatar` con: modo, CUIT del emisor (el del proveedor, solo dígitos), punto de venta, código de comprobante, número, fecha de emisión (YYYYMMDD), importe total en la moneda del comprobante, código de autorización, documento del receptor (80 + CUIT de la empresa).
5. Resultado:
   - `Resultado` = `A` → `VERIFICADO` (si trae observaciones, se guardan en el detalle igual).
   - `Resultado` = `R` u `O` → `OBSERVADO` con el texto de observaciones y errores de ARCA.
   - Respuesta **sin `Resultado`** (solo `Errors`: token inválido, CUIT no autorizado para `wscdc`, error interno), error de conexión o tiempo de espera → `SIN_VERIFICAR`, "ARCA no respondió: …" con el texto del error. *(Decisión mía: el rechazo de negocio siempre trae `Resultado`; los errores de pedido o de acceso vienen sin él. Así una empresa que no habilitó `wscdc` en su certificado ve todo en amarillo, no en rojo.)*
6. Guarda estado, detalle y `verificadoEn` en una escritura propia y audita (`accion: 'VERIFICAR_ARCA'`, `datos: { estado, detalle }`).

Tiempo de espera de la consulta: **10 segundos** *(decisión mía)*.

### Cuándo se verifica

- **Al crear** el comprobante: después de que la transacción del alta confirma, `crear` llama a `verificar(id)` y devuelve el comprobante ya con el estado. Si `verificar` lanza algo inesperado, el alta no se deshace: queda *Sin verificar* con el mensaje.
- **Botón "Verificar en ARCA"** en el detalle: `POST /compras/comprobantes/:id/verificar-arca` (permiso `fc.crear`). Visible para comprobantes no anulados que correspondan (factura/ND/NC con letra).
- **Corregir el código:** `PATCH /compras/comprobantes/:id/autorizacion` con `{ codigoAutorizacion, modoAutorizacion }` (permiso `fc.crear`), solo comprobantes no anulados que correspondan; guarda, audita y vuelve a verificar. En el detalle, un botón "Corregir CAE" abre un modal con los dos campos.

### Cliente WSCDC

- `apps/api/src/arca/wscdc.ts`: armado del XML de `ComprobanteConstatar` y `ComprobanteDummy`, lectura de la respuesta (`Resultado`, `Observaciones/Obs`, `Errors/Err`). Pruebas con fixtures como `wsfe.spec.ts`.
- `ArcaRealCdc extends ArcaReal` con `servicio = 'wscdc'` y endpoints nuevos en `ENDPOINTS`: homologación `https://wswhomo.afip.gov.ar/WSCDC/service.asmx`, producción `https://servicios1.afip.gov.ar/WSCDC/service.asmx` (URLs y nombres de campos según el manual de WSCDC, **a verificar** con un certificado real, como los demás servicios).
- `ArcaSimuladoCdc` para el ambiente SIMULADO: **sin una respuesta cargada, el comprobante queda `SIN_VERIFICAR` con "Ambiente simulado: no se consultó a ARCA"**. Las pruebas cargan respuestas por comprobante (`A`, o `R` con observaciones), fuerzan sin conexión o respuesta sin `Resultado`, y cuentan consultas. Fuera de pruebas no se cargan respuestas. *(Decisión mía, mismo patrón que `ArcaSimuladoFce`: `SIMULADO` es el ambiente por defecto de toda empresa sin certificado, y marcar en verde lo que nunca se consultó contradice el propósito.)*
- Interfaz `ClienteConstatacion { constatar(d): Promise<ResultadoConstatacion>; probar() }`.

### Cuando cambia la clave del comprobante

Hoy lo único que cambia la clave de un comprobante ya cargado es el emparejamiento con una FCE recibida (`ventas/fce/registro.service.ts`, `compraDe`), que pasa `fce` a `true` y cambia el código de comprobante (1 → 201). En ese mismo `update`, si `verificacionArca` no es null, pasa a `SIN_VERIFICAR` con "Cambió a factura de crédito MiPyME: vuelva a verificar". *(Decisión mía: no se reverifica ahí para no hacer depender el registro de FCE de la red; el botón queda a mano.)*

### Pantallas

- **Lista de comprobantes de compra:** columna "ARCA" con insignia (Verificado verde, Observado rojo, Sin verificar amarillo, vacío si null) y filtro "Verificación ARCA" (Todos / Verificados / Observados / Sin verificar).
- **Detalle:** código y modo, insignia con el detalle y la fecha de la última consulta, botones "Verificar en ARCA" y "Corregir CAE".
- **Al guardar** la factura: si queda Observado o Sin verificar, la notificación de éxito lo dice ("Comprobante cargado. ARCA lo observó: …" en amarillo).

## Restricciones

- Multi-empresa: las columnas son de `ComprobanteCompra` (ya en `MODELOS_DE_EMPRESA`); el ticket de WSAA de `wscdc` se guarda en `TokenArca` con su `servicio`.
- Mensajes y textos en castellano rioplatense, como el resto.
- Ningún test llama a ARCA real.

## Lo que queda al constructor

- Nombres internos, forma exacta del XML (siguiendo el manual), ubicación del servicio dentro de compras.
- Cómo se ve el modal de corrección.
