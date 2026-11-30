# Entrega 61 — Lotes, números de serie y vencimientos (diseño)

## Intención
El stock se lleva hoy por artículo y depósito, sin distinguir qué partida o qué unidad entra o sale. La entrega 61 agrega el control por **lote con vencimiento** y por **número de serie** para los artículos que lo necesiten. Con eso, el sistema puede responder:
- cuánto queda de cada lote y qué está por vencer;
- no sacar mercadería vencida sin aviso;
- a qué clientes fue un lote y de qué proveedor vino;
- la historia de un número de serie (garantías).

Ítem 21 de `docs/pendientes.md` (sección 1.3). El usuario pidió prepararlo "para todo".

Se divide en dos entregas, a pedido del usuario:
- **61 (esta):** motor, entradas, salidas de ventas y salidas manuales, y consultas.
- **61b:** transferencias, inventario y devoluciones (de venta, al proveedor y la casilla *Devuelve mercadería* de las notas de crédito) con lote.

## Objetivos
- **Marca por artículo:** sin control, con lote (opcionalmente con vencimiento obligatorio) o con número de serie. Los artículos sin control siguen exactamente como hoy.
- **Saldo por lote o serie dentro de cada depósito.** Cada movimiento del kardex lleva su lote o serie.
- **Entradas con lote o serie:**
  - recepción;
  - compra directa (factura de compra con renglón directo que controla stock);
  - stock inicial.
- **Salidas con lote o serie:**
  - remito de entrega;
  - factura de venta que mueve stock (sin remito);
  - salida manual.
  - En todas, el sistema propone los lotes que vencen antes (FEFO) y el usuario los puede cambiar. Los números de serie se eligen uno por uno.
- **Mercadería vencida:** avisa o bloquea según la configuración de stock.
- **Consultas:**
  - existencias por lote;
  - vencimientos de los próximos N días (incluye los vencidos);
  - trazabilidad de un lote o de un número de serie;
  - columna de lote en el kardex.
- **PDF:** el remito y la factura muestran el lote, con su vencimiento, o la serie de cada renglón.

## No objetivos
- Costo por lote: el costo sigue siendo el promedio del artículo.
- Lotes en transferencias, inventario y devoluciones: quedan para la 61b. Hasta entonces esos circuitos rechazan los artículos con lote o serie (§6).
- Etiquetas y códigos de barras, lotes de producción (entrega 63), recall automático, garantías con vencimiento propio, reservas por lote.

## Anti-objetivos
- Que el saldo por lote no coincida con el saldo del artículo en el depósito.
- Que un número de serie esté dos veces en stock.
- Que la carga de los artículos sin control se vuelva más pesada.

## Enfoques
- **A (elegido por el usuario): el lote y la serie como dimensión del stock.** Saldo por lote, movimientos con lote, propuesta FEFO editable al salir. Es la única que responde "para todo".
- **B: lote informativo en los comprobantes.** Descartada: no sabe cuánto queda de cada lote ni evita vender vencido.
- **C: asignación FEFO automática sin elegir.** Descartada: la trazabilidad no sería confiable si el depósito despacha otro lote. Igual se usa como valor por defecto cuando la API no recibe lotes (§3).

## Diseño

### 1. Modelo
- **Enum `ControlLote`** (`NINGUNO | LOTE | SERIE`), en su propia migración.
- **`Articulo`:**
  - `controlLote ControlLote @default(NINGUNO)`;
  - `exigeVencimiento Boolean @default(false)` (solo con `LOTE`).
  - Requiere `controlaStock` (`El control de lote o serie requiere que el artículo controle stock`).
  - La marca solo se cambia sin stock en ningún depósito: `No se puede cambiar el control de lote o serie con stock`.
  - *Exige vencimiento* se puede cambiar en cualquier momento: los lotes que ya existen sin vencimiento quedan así y van al final de la propuesta. *(Decisión mía.)*
- **`Lote`:**
  - campos `{ id, empresaId, articuloId, codigo, vencimiento Date?, creadoEn }`, único `(empresaId, articuloId, codigo)`;
  - en los artículos con serie, cada número de serie es un `Lote` (código = número de serie, sin vencimiento).
- **`SaldoLote`:** campos `{ id, empresaId, loteId, depositoId, cantidad }`, único `(empresaId, loteId, depositoId)`. En los artículos con lote o serie, la suma de los `SaldoLote` del depósito es igual al `SaldoStock` del artículo en ese depósito (anti-objetivo).
- **`MovimientoStock.loteId String?`:**
  - un renglón con varios lotes genera un movimiento por lote, todos con el mismo `origenRenglonId`;
  - los movimientos de solo importe (`AJUSTE_COSTO`) y las regularizaciones no llevan lote.
- **`ConfigStock.lotesVencidos ModoStockNegativo @default(AVISAR)`:** al sacar un lote vencido a la fecha del movimiento, avisa o bloquea. *(Decisión mía: reusa el enum del stock negativo.)*
- Modelos nuevos en `MODELOS_DE_EMPRESA`.

### 2. Motor
- **`Movimiento`** agrega `lote?: { codigo: string; vencimiento?: Date | null }` (entradas) y `loteId?: string` (salidas y anulaciones).
- **Validaciones en `mover`** con un artículo con control:
  - **Entrada sin lote:** `Indique el lote de <código>`. Con vencimiento obligatorio y sin vencimiento: `Indique el vencimiento del lote <lote> de <código>`.
  - **Lote existente con otro vencimiento:** `El lote <lote> de <código> ya existe con vencimiento <dd/mm/aaaa>`. El mismo vencimiento, o sin vencimiento, reusa el lote.
  - **Lote existente sin vencimiento y una entrada que trae vencimiento:** el lote toma ese vencimiento. Con *Exige vencimiento* y la entrada sin fecha, si el lote ya tiene vencimiento, vale el del lote. *(Decisión mía.)*
  - **Serie:**
    - la cantidad de cada movimiento es 1 (`Cada número de serie es una unidad`);
    - al entrar, la serie no puede tener saldo en ningún depósito (`El número de serie <s> de <código> ya está en stock`).
  - **Salida sin `loteId`:** `Indique el lote de <código>`.
  - **Salida que supera el saldo del lote en el depósito:** `El lote <lote> de <código> tiene <s> en <depósito>`. Se valida **siempre**, aunque el stock negativo esté en AVISAR y aunque haya `forzar`: el saldo por lote nunca es negativo.
  - **Lote vencido** (`vencimiento < fecha`): `El lote <lote> de <código> está vencido (<dd/mm/aaaa>)`. Bloquea o avisa según `lotesVencidos`. Con `forzar` solo avisa.
  - **Excepción con `forzar`** (solo la emisión de una factura ya autorizada por ARCA, §5):
    - Si el lote elegido ya no alcanza (otra venta lo consumió entre la validación y el CAE), lo que falta se reasigna con la propuesta, vencidos incluidos, y se avisa: `Se cambió el lote de <código>: <lotes>`.
    - Si no hay lotes suficientes en el depósito, el faltante sale del último lote elegido y lo deja negativo, con el aviso `El lote <lote> de <código> quedó negativo: regularícelo con un inventario`.
    - La factura autorizada no se puede rechazar. *(Decisión mía.)*
  - **Artículo sin control con lote:** el lote se ignora *(decisión mía)*.
- **`revertirOrigen`** copia el `loteId`. Si la anulación de una entrada deja un saldo de lote negativo, da 400: `El lote <lote> de <código> ya tiene salidas: anúlelas primero`.
- **Lectores del movimiento de un renglón:** los lugares que hoy leen un solo movimiento por `origenRenglonId` pasan a sumar todos los movimientos del renglón. Por ejemplo, el valor recibido en `alFacturar` de compras, la salida del remito en la devolución de ventas y el costo de salida en `vendido`.

### 3. Propuesta FEFO
- `GET /api/stock/lotes/propuesta?articuloId=&depositoId=&cantidad=&fecha=` devuelve `{ lotes: { loteId, codigo, vencimiento, cantidad }[], faltante }`:
  - toma los lotes con saldo en el depósito, primero los de vencimiento más cercano (sin vencimiento al final, luego los más viejos);
  - vencidos a la fecha: con `lotesVencidos = AVISAR` van al final de la propuesta (con el aviso de §2); con `BLOQUEAR` se excluyen;
  - `faltante` es lo que no alcanza.
  - La respuesta incluye también `disponibles`: todos los lotes con saldo en el depósito (vencidos marcados), para que el modal permita elegir cualquiera. *(Decisión mía.)*
  - En los artículos con serie, propone las series más viejas.
- Las salidas aceptan, por renglón, `lotes?: { loteId, cantidad }[]` o `series?: string[]`:
  - **Si no vienen y el artículo controla lote,** el servidor aplica la misma propuesta. Con faltante: `No hay lotes suficientes de <código> en <depósito>: hay <h>, se piden <p>`.
  - **En los artículos con serie,** las series son obligatorias: `Indique los números de serie de <código>`.
  - **La suma tiene que coincidir con la cantidad del renglón:** `Los lotes de <código> suman <x> y el renglón <y>`.

### 4. Entradas
- **Renglones de la recepción, de la factura de compra (directa) y del stock inicial:** agregan `lotes?: { codigo, vencimiento?, cantidad }[]` o `series?: string[]`.
- **Obligatorios** si el artículo controla lote o serie. La suma tiene que coincidir con la cantidad: mismo mensaje que §3, con *entrada*.
- **Series:**
  - la cantidad del renglón es entera y es la cantidad de series;
  - sin repetidas en el comprobante (`El número de serie <s> está repetido`).
- **Factura de compra desde la recepción:** no pide lotes, porque los trajo la recepción. Excepción: si la recepción no movió stock (se recibió antes de que el artículo controlara stock), el renglón entra como compra directa y pide sus lotes como un renglón directo. *(Decisión mía.)*

### 5. Salidas
- **Remito de entrega, factura de venta que mueve stock y salida manual:** lotes o series por renglón, según §3.
- **Factura de venta (decisión mía):**
  - Los lotes o series elegidos se guardan al guardar el comprobante, en un modelo nuevo `ComprobanteVentaRenglonLote { empresaId, renglonId, loteId, cantidad }`. Sin lotes elegidos, se guarda la propuesta FEFO del momento.
  - Se vuelven a validar al prevalidar, antes de pedir el CAE.
  - La emisión (`alEmitir`, con `forzar`) saca exactamente esos lotes, con la excepción de §2.
  - El PDF del borrador y el del comprobante muestran esos lotes.
  - Los renglones facturados desde un remito muestran en el PDF los lotes del movimiento del remito.
- **Pedidos y reservas:** no cambian; la reserva sigue siendo por artículo.

### 6. Circuitos de la 61b (hasta entonces)
- Con un artículo con lote o serie, rechazan: `El artículo <código> controla lote o serie: <circuito> con lote llega en la entrega 61b`.
- Los circuitos son:
  - transferencia e inventario (documentos de stock);
  - remito de devolución de venta;
  - nota de crédito de venta con devolución;
  - devolución al proveedor;
  - casilla *Devuelve mercadería* de compras.
- *(Decisión mía: es temporal; evita saldos de lote descuadrados.)*

### 7. Consultas
- **`GET /api/stock/lotes?articuloId=&depositoId=&conStock=`:** artículo, lote o serie, vencimiento, depósito, cantidad y días hasta el vencimiento.
- **`GET /api/stock/vencimientos?dias=30&depositoId=`:** lotes con saldo que vencen dentro de N días o ya vencidos, ordenados por vencimiento.
- **`GET /api/stock/lotes/:id/trazabilidad`:** movimientos del lote con fecha, tipo, documento (con el rótulo de la columna Documento del kardex), tercero (proveedor de la recepción o la compra, cliente del remito o la factura), depósito y cantidad.
- **`GET /api/stock/series?numero=`:** busca una serie en todos los artículos y devuelve su trazabilidad.
- **Kardex:** columna *Lote/serie*.
- **Exportación** a planilla y PDF, como las demás consultas de stock.

### 8. Pantallas
- **Artículo:** *Control de lote* (Sin control / Lote / Número de serie) y *Exige vencimiento*.
- **Recepción, factura de compra (renglón directo) y stock inicial:**
  - botón *Lotes* en los renglones de artículos con control;
  - abre un modal con filas de código, vencimiento y cantidad, o un cuadro de números de serie (uno por línea);
  - el renglón muestra el resumen.
- **Remito, factura de venta y salida manual:**
  - botón *Lotes* en los renglones de artículos con control;
  - abre un modal con la propuesta FEFO editable (lote, vencimiento, disponible, a sacar), o la lista de series con stock para marcar;
  - si el usuario no abre el modal, se manda la propuesta.
- **Stock → *Lotes y vencimientos*:** existencias por lote con un filtro de días y color en los vencidos.
- **Stock → *Trazabilidad*:** búsqueda por artículo y lote, o por número de serie.

## Restricciones
- Enum en su propia migración; desplegar en las tres bases.
- Mensajes exactos de §1–§6.
- Las pruebas de toda la API, la web y la e2e siguen pasando sin tocar los artículos sin control.

## Lo que queda al constructor
- Cómo se reparte el código entre el motor y un módulo de lotes.
- Índices de `SaldoLote` y `MovimientoStock.loteId`.
- El formato del resumen de lotes en el renglón y en el PDF.
