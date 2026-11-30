# Entrega 61b — Lotes y series en transferencias, inventario y devoluciones (diseño)

## Intención
La entrega 61 agregó el control por lote, con vencimiento, y por número de serie en el motor, las entradas, las salidas de ventas, la salida manual y las consultas. Los circuitos que faltaban rechazan los artículos con control, con el mensaje `… con lote llega en la entrega 61b`.

La 61b los completa:
- transferencia;
- inventario físico;
- remito de devolución de venta;
- nota de crédito de venta con devolución;
- devolución al proveedor;
- casilla *Devuelve mercadería* de la nota de crédito de compra.

Con esto, el control por lote o serie funciona en todo el stock. El usuario aprobó el diseño corto de la conversación.

## Objetivos
- **Transferencia:** sale de los lotes elegidos (o de la propuesta FEFO) y entra al depósito de destino con el **mismo lote** y vencimiento. Las series se eligen.
- **Inventario físico por lote:** en los artículos con control se cuenta cada lote. La diferencia de cada lote es un sobrante o un faltante. Se pueden cargar lotes nuevos.
- **Devoluciones de venta** (remito de devolución y nota de crédito con devolución): solo admiten los lotes o series que salieron en el origen, menos lo ya devuelto de cada uno. Sin elegir, se propone lo que salió.
- **Devolución al proveedor y casilla *Devuelve mercadería*:** salen como cualquier salida de la 61, con los lotes elegidos o la propuesta.
- **Sin rechazos de la 61b:** se quita `rechazar61b` de todos los circuitos.

## No objetivos
- Costo por lote: el costo sigue siendo el promedio del artículo.
- Recall, etiquetas, lotes de producción.
- Reservas por lote.
- Los menores diferidos de la 61: van a un pulido aparte.

## Anti-objetivos
- Que la suma de los saldos de lote deje de coincidir con el saldo del artículo en un depósito.
- Que una devolución de venta reingrese un lote o una serie que no salió a ese cliente.

## Enfoques
- **A (elegido): el mismo modelo de la 61**, con dos agregados:
  - la entrada de una transferencia usa el `loteId` de la salida;
  - las devoluciones de venta validan contra los movimientos de salida del origen.
- **B: devoluciones de venta con cualquier lote del artículo.** Descartada: rompe la trazabilidad (anti-objetivo).

## Diseño

### 1. Transferencia
- Cada renglón agrega `lotes?: { loteId, cantidad }[]` o `series?: string[]`, como las salidas de la 61, con la misma propuesta FEFO y los mismos mensajes.
- **Salida:** un movimiento por lote en el depósito de origen.
- **Entrada:** un movimiento por lote en el destino, con el mismo `loteId`, el mismo costo e importe y `regularizar: false`, como hoy.
- **El vencimiento** no se valida en la transferencia, y la propuesta automática incluye los lotes vencidos (siempre por vencimiento). *(Decisión mía: mover mercadería vencida entre depósitos no es venderla.)*
- **Anulación:** como hoy, con `revertirOrigen`, que ya copia el lote.

### 2. Inventario físico
- Los renglones de artículos con control agregan `lotes: { loteId?, codigo?, vencimiento?, cantidadContada }[]`, obligatorio en esos artículos: `Indique los lotes contados de <código>`.
  - `loteId`: un lote existente.
  - `codigo` (con vencimiento opcional): un lote nuevo o existente, resuelto como en las entradas de la 61.
- **Lotes con saldo en el depósito que no vienen en el renglón:** se toman como contados en cero. El renglón significa "conté todo este artículo", igual que hoy. *(Decisión mía.)*
- **Diferencia por lote** (`contado − saldo del lote`):
  - el sobrante entra al costo promedio en ese lote;
  - el faltante sale de ese lote.
  - Va contra las cuentas de sobrantes y faltantes, como hoy.
  - La cantidad del renglón del documento es la suma de las diferencias.
- **Series:** cada serie contada vale 0 o 1 (`Cada número de serie es una unidad`). La serie que está en stock en otro depósito se rechaza, con el mismo mensaje de la entrada de la 61.
- **El vencimiento** no se valida en el inventario.

### 3. Remito de devolución de venta
- **Renglones:** cada renglón (`remitoRenglonOrigenId`, `cantidad`) agrega `lotes?: { loteId, cantidad }[]` o `series?: string[]`.
- **Lo devolvible de cada lote** es lo que salió en el renglón de origen (movimientos `REMITO` de ese renglón, sin anular) menos lo que ya volvió con otras devoluciones de ese renglón (movimientos `DEVOLUCION_VENTA` de remitos de devolución confirmados, por lote).
- **Validaciones:**
  - un lote que no salió en el origen: `El lote <lote> de <código> no salió en el remito <número>` (para series: `El número de serie <s> de <código> no salió en el remito <número>`);
  - una cantidad mayor a lo devolvible: `Del lote <lote> de <código> se pueden devolver <q>`.
- **Sin lotes** (artículo con lote) se propone lo devolvible, en el orden en que salió. En los artículos con serie las series son obligatorias, como en las salidas.
- **Entrada:** al costo de salida de ese lote en el origen (Σimporte/Σcantidad de sus movimientos).

**Cálculo común de lo devolvible por lote** (vale para el remito de devolución y para la nota de crédito; decisión mía):
- El fondo de cada lote es el **renglón de remito de origen**, o el renglón de la factura cuando salió con la factura. Lo devolvible es lo que salió de ese renglón en ese lote, menos todo lo que ya volvió de él en ese lote:
  - lo que volvió con remitos de devolución confirmados;
  - lo que volvió con notas de crédito con devolución de cualquier factura que haya facturado el renglón (emitidas o con número reservado).
- Así un mismo lote no puede volver dos veces, una por cada camino (anti-objetivo).
- El tope por factura sigue siendo el límite por artículo que ya existe (`vendido`). Si un renglón de remito se facturó en varias facturas, sus lotes son un solo fondo para todas.
- **Ventas anteriores al control** (movimientos sin lote): no se pueden devolver con lote. Se rechazan con `La salida de <código> es anterior al control de lote: regularice con un inventario`.

### 4. Nota de crédito de venta con devolución
- **Lo que salió en el comprobante asociado, por lote:**
  - los movimientos `VENTA` de la factura;
  - los movimientos `REMITO` de los renglones de remito facturados en ella;
  - menos lo devuelto con otras notas de crédito con devolución del mismo asociado (movimientos `DEVOLUCION_VENTA` por lote).
- **Validaciones:** las mismas que en §3, con `no salió en la factura <letra número>`. En los artículos con serie las series son obligatorias, como en el remito de devolución. *(Decisión mía.)*
- **Guardado:**
  - los lotes o series elegidos se guardan al guardar el borrador, en `ComprobanteVentaRenglonLote` (el mismo modelo que la factura de la 61);
  - se revalidan al prevalidar;
  - al emitir entran exactamente esos.
  - Sin lotes elegidos, se guarda la propuesta.
  - El borrador los devuelve para editarlo, como la factura.
- **Entrada:** al costo de salida de ese lote en el asociado.

### 5. Devolución al proveedor y casilla *Devuelve mercadería*
- **Devolución al proveedor:** renglones con `lotes?: { loteId, cantidad }[]` o `series?`, con `movimientosSalida` de la 61 (propuesta, vencidos, series).
- **Nota de crédito de compra con la casilla:**
  - Los renglones directos de artículos con control sacan sus lotes igual, con `forzar` (la casilla nunca bloquea; spec E60).
  - El campo `lotes` del renglón de compra acepta `{ loteId, cantidad }` en la nota de crédito con la casilla, y `{ codigo, vencimiento, cantidad }` en las entradas. *(Decisión mía: un solo campo, validado según el caso.)*
  - Con `forzar` y un lote que no alcanza, vale la excepción de la 61: el lote queda negativo, con aviso.
  - Los números de serie son obligatorios (falta un dato, no stock). Una serie que no está en el depósito sale igual y queda en −1, con aviso. *(Decisión mía.)*
- **Nota de crédito desde la devolución (E60):** no mueve cantidad, así que no lleva lotes.

### 6. Pantallas
- **Transferencia (documento de stock), devolución al proveedor y nota de crédito de compra con la casilla:** botón *Lotes* de salida (`BotonLotes` de la 61).
- **Remito de devolución y nota de crédito de venta con devolución:** botón *Lotes* con la lista de lo devolvible del origen, en lugar de la propuesta FEFO. Endpoints:
  - `GET /api/ventas/remitos/devolvibles-lotes?remitoRenglonId=`;
  - `GET /api/ventas/comprobantes/:id/devolvibles-lotes?articuloId=`.
  - Ambos devuelven `{ loteId, codigo, vencimiento, cantidad }[]`.
- **Inventario físico:**
  - una fila por lote con saldo en el depósito (sistema, contado, diferencia);
  - botón *Agregar lote* para un lote nuevo;
  - en los artículos con serie, la lista de series con un tilde de *contada* y la carga de series nuevas.

## Restricciones
- Mensajes exactos de §2–§4.
- Los artículos sin control siguen igual: toda la suite actual pasa.
- Sin modelos nuevos: si hiciera falta un campo, va en su propia migración.

## Lo que queda al constructor
- Dónde vive el cálculo de lo devolvible por lote (sugerido: `lotes.ts`).
- El formato del modal de devolución (reusa `ModalLotesSalida` con otra fuente de datos).
