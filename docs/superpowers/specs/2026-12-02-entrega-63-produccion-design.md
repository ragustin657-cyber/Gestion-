# Entrega 63 — Producción: fórmulas y órdenes de producción (diseño)

## Intención
Hoy el stock solo entra por compras, inventario o devoluciones, así que una empresa que arma o fabrica no tiene cómo registrarlo. La entrega 63 agrega:
- **fórmulas** (lista de insumos por producto);
- **órdenes de producción** que consumen los insumos y dan de alta el producto terminado, al costo de los insumos más un costo de conversión, con lotes y costo por depósito.

Ítem 22 de `docs/pendientes.md` (sección 1.3). El usuario eligió el enfoque A.

## Objetivos
- **Fórmula por producto:**
  - cantidad base que rinde;
  - insumos con su cantidad para esa base y un porcentaje de merma opcional;
  - costo de conversión por unidad opcional (mano de obra y gastos), con su cuenta contable.
- **Orden de producción:**
  - producto, cantidad, depósito de los insumos y depósito del producto, fecha;
  - los insumos se proponen con la fórmula y se pueden ajustar.
  - Estados: *Pendiente*, *En curso*, *Terminada*, *Cerrada*, *Anulada*.
- **Terminación en partes:** cada parte consume los insumos proporcionales y da de alta esa cantidad del producto. Cada una tiene su asiento y se puede anular.
- **Costo del producto terminado:** el de los insumos consumidos (al costo de su depósito, E62) más el costo de conversión.
- **Lotes y series (E61):**
  - los insumos con control salen de los lotes elegidos o de la propuesta FEFO;
  - el producto con control entra con el lote o las series que se indiquen.
- **Cierre:** termina la orden aunque falte producir. **Anulación:** solo sin partes vigentes.
- **Consultas:**
  - órdenes por estado;
  - detalle de la orden, con sus partes y los lotes consumidos y producidos;
  - la trazabilidad (E61) muestra la producción como documento;
  - PDF de la orden (hoja de producción con los insumos a retirar).

## No objetivos
- MRP: necesidades de materiales a partir de pedidos, compras sugeridas, capacidad de máquinas.
- Rutas de fabricación, centros de trabajo y tiempos.
- Subproductos y coproductos (una orden produce un solo artículo).
- Fórmulas con versiones o vigencias: una sola fórmula por producto, editable.
- Producción con terceros (façon).

## Anti-objetivos
- Que el producto terminado entre con un costo distinto de lo que salió de insumos más la conversión.
- Que se pierda la trazabilidad de qué lotes de insumos fueron a qué lote de producto.

## Enfoques
- **A (elegido): fórmulas y órdenes con terminación en partes.**
- **B: solo armado de kits (documento de transformación).** Descartada: no planifica ni produce en partes.
- **C: MRP.** Descartada: es varias veces más grande y supone otra forma de trabajar.

## Diseño

### 1. Modelo
- **`Formula`:**
  - campos `{ id, empresaId, articuloId (producto) @unique por empresa, cantidadBase Decimal > 0 (por defecto 1), costoConversion Decimal ≥ 0 (por unidad, por defecto 0), cuentaConversionId?, activa, observaciones? }`;
  - `FormulaRenglon { formulaId, orden, articuloId (insumo), cantidad > 0 (para la cantidad base), mermaPct ≥ 0 (por defecto 0) }`.
- **`OrdenProduccion`:**
  - campos `{ id, empresaId, numero, fecha, articuloId, cantidad, cantidadTerminada, depositoInsumosId, depositoProductoId, costoConversionUnitario, cuentaConversionId?, estado, observaciones?, motivoAnulacion?, creadoPor }`;
  - `OrdenProduccionRenglon { ordenId, orden, articuloId, cantidadPorUnidad Decimal(18,6), cantidadPlanificada, cantidadConsumida }`, donde `cantidadPorUnidad` = cantidad de la fórmula × (1 + merma) / cantidad base, redondeada a 6 decimales.
- **`ParteProduccion`:** `{ id, empresaId, ordenId, numero (correlativo de la orden), fecha, cantidad, costoInsumos, costoConversion, estado (VIGENTE | ANULADA), asientoId?, asientoAnulacionId?, creadoPor }`.
- **Enums** en su propia migración:
  - `EstadoOrdenProduccion` (PENDIENTE, EN_CURSO, TERMINADA, CERRADA, ANULADA);
  - `EstadoParteProduccion`;
  - `TipoMovimientoStock` agrega `PRODUCCION_CONSUMO` y `PRODUCCION_ALTA`.
- **Numeración** `ORDEN_PRODUCCION`.
- **Modelos** en `MODELOS_DE_EMPRESA`.

### 2. Fórmulas
- **Endpoints:**
  - `GET /api/produccion/formulas`;
  - `GET /api/produccion/formulas/:id`;
  - `POST` (alta);
  - `PUT /:id` (reemplaza los renglones);
  - `PATCH /:id/activa`.
- **Validaciones:**
  - producto y insumos que controlan stock: `El artículo <código> no controla stock`;
  - el producto no puede ser insumo de sí mismo: `El producto no puede ser insumo de su propia fórmula`;
  - insumos sin repetir: `El insumo <código> está repetido`;
  - una fórmula por producto: `El producto ya tiene fórmula`;
  - con costo de conversión, la cuenta es obligatoria e imputable: `Indique la cuenta del costo de conversión`.
- **Permisos:** alta y edición, `stock.operar`; consulta, `stock.ver`.

### 3. Órdenes
- **Alta:** `POST /api/produccion/ordenes` con `{ articuloId, cantidad > 0, fecha, depositoInsumosId, depositoProductoId?, renglones?: { articuloId, cantidadPorUnidad }[], observaciones? }`.
  - El depósito del producto, si no se indica, es el de los insumos.
  - **Sin renglones** se toman de la fórmula (`El producto no tiene fórmula: indique los insumos`).
  - **El costo de conversión y su cuenta** se copian de la fórmula al crear la orden. *(Decisión mía: los cambios posteriores de la fórmula no afectan órdenes ya creadas.)*
  - La orden nace *Pendiente*.
  - `cantidadPlanificada = cantidadPorUnidad × cantidad`.
- **Consultas:** `GET /api/produccion/ordenes?estado=&articuloId=` y `GET /:id` (con renglones, partes y lotes de cada parte).
- **Terminación:** `POST /:id/terminar` con `{ fecha, cantidad > 0, insumos?: { articuloId, cantidad?, lotes?, series? }[], lotes?, series? }`. Los `lotes` y `series` de arriba son los del producto.
  - **Consumo real** *(decisión mía)*: la `cantidad` de un insumo es lo realmente usado. Sin indicar, se usa la teórica, `cantidadPorUnidad × cantidad` redondeada a 4 decimales. Cada parte redondea por su cuenta; las diferencias con lo planificado se ven en el detalle (planificado contra consumido).
  - **Insumo con número de serie y cantidad no entera:** 400 `El insumo <código> lleva número de serie: indique una cantidad entera`. El usuario la indica a mano.
  - **Validaciones:**
    - solo en *Pendiente*, *En curso* o *Terminada* (se puede producir de más en otra parte): `La orden está <estado>`, para *Cerrada* o *Anulada*;
    - se puede terminar más de lo planificado (se avisa, no bloquea): `Se terminaron <x> de <y> planificadas`. *(Decisión mía.)*
  - **Consumo:** de cada insumo, `cantidadPorUnidad × cantidad`.
    - Sale del depósito de insumos con `PRODUCCION_CONSUMO`.
    - Se valúa al costo del depósito y respeta el modo de stock negativo.
    - Con lotes, de los elegidos o de la propuesta FEFO de E61.
  - **Alta:** el producto entra al depósito del producto con `PRODUCCION_ALTA`.
    - Importe = Σ consumo + cantidad × costo de conversión.
    - Con lote o serie del producto, los indicados (obligatorios, como en las entradas de E61).
  - **Movimientos:** todos con `origenTipo: 'PRODUCCION'`, `origenId` = la parte y `origenRenglonId` = el renglón de la orden. El alta va sin renglón.
  - **Asiento** de la parte:
    - Mercaderías (D) por el costo de conversión, contra la cuenta de conversión (H);
    - insumos y producto se compensan dentro de Mercaderías;
    - más las regularizaciones de stock negativo, como en las demás salidas.
    - Si el costo de conversión es cero y no hay regularizaciones, no hay asiento.
  - **Estado:** la orden pasa a *En curso*, o a *Terminada* cuando `cantidadTerminada ≥ cantidad`.
- **Anular una parte:** `POST /:id/partes/:parteId/anular { motivo }`. Vale también en una orden *Cerrada*, que sigue *Cerrada*. En las demás, el estado se recalcula: *Pendiente* sin partes vigentes, *En curso* o *Terminada* según la cantidad. *(Decisión mía.)*
  - Revierte sus movimientos (`revertirOrigen`) y su asiento.
  - Resta la cantidad terminada y la consumida, y recalcula el estado.
  - Si el lote del producto ya tuvo salidas, rige el error de E61: `El lote <lote> de <código> ya tiene salidas: anúlelas primero`.
- **Cerrar:** `POST /:id/cerrar { motivo }`, desde *Pendiente* o *En curso* (otro estado: `La orden está <estado>`). Queda *Cerrada* y ya no se termina.
- **Anular:** `POST /:id/anular { motivo }`, en cualquier estado salvo *Anulada*, solo sin partes vigentes (`La orden tiene partes terminadas: anúlelas primero`).
- **Fórmula inactiva:** no se pueden crear órdenes que tomen los insumos de la fórmula (`La fórmula está inactiva`). Con insumos indicados a mano, sí. Las órdenes que ya existen no cambian. *(Decisión mía.)*
- **PDF:** `GET /:id/pdf`, con la hoja de producción: producto, cantidad, depósitos, insumos con la cantidad planificada y las partes.

### 4. Consultas y trazabilidad
- **Kardex y trazabilidad:** rótulo del documento `Producción N° <orden>-<parte>`.
- **Trazabilidad hacia atrás** *(decisión mía)*: la trazabilidad de un lote o serie producido agrega `insumos: { parte, articulo, lote, cantidad }[]`, con los lotes de insumos consumidos en las partes que lo produjeron.
  - El vínculo es por parte: si una parte produjo varios lotes del producto, todos muestran los insumos de esa parte.
  - Para un vínculo exacto, una parte por lote.
- **Valuación:** sin cambios; los movimientos se compensan dentro de Mercaderías.

### 5. Pantallas
- **Menú Stock → *Producción*:** *Fórmulas* y *Órdenes de producción*.
- **Fórmulas:** grilla de insumos (artículo, cantidad, merma %), cantidad base, costo de conversión y cuenta.
- **Orden nueva:** producto (propone los insumos de la fórmula), cantidad, depósitos, fecha; grilla de insumos editable.
- **Detalle de la orden:**
  - estado, avance (terminado / planificado), insumos (planificado y consumido), partes con *Anular*;
  - botones *Terminar*, *Cerrar*, *Anular* y *PDF*.
- **Terminar:** cantidad y fecha. Con lotes, el botón *Lotes* de E61 para cada insumo con control (salida) y para el producto (entrada).

## Restricciones
- Enums en su propia migración; desplegar en las tres bases.
- Mensajes exactos de §2–§3.
- Los artículos sin control de lote y con la casilla de costo por depósito apagada se comportan como el resto del stock.

## Lo que queda al constructor
- Cómo se reparte el código entre el servicio de órdenes y el motor (sugerido `src/produccion/`).
- El formato del PDF.
- El orden de bloqueo: artículos en orden de id, como el resto del stock.
