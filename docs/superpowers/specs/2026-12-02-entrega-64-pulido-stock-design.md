# Entrega 64: pulido de stock, lotes y producción (menores de las entregas 60 a 63)

## Intención

Las entregas 60 a 63 (devolución al proveedor, lotes y series, costo por depósito, producción) dejaron 28 observaciones menores diferidas. Esta entrega corrige las que afectan a quien usa el sistema y deja documentadas las demás, para que el circuito de stock quede prolijo antes de seguir con temas nuevos.

## Objetivos, no objetivos y antiobjetivos

- **Objetivos:** que cada punto de la lista "Se corrige" se comporte como se describe, con una prueba que lo fije.
- **No objetivos:** el selector de artículos con búsqueda para sacar el tope de 200 artículos de varias pantallas. Es un patrón de todo el sistema y merece su propia entrega; queda en pendientes.
- **Antiobjetivos:** cambiar el comportamiento de los circuitos que ya funcionan (costeo, lotes FEFO, asientos). Ninguna corrección cambia un importe ni un asiento ya registrado. Sin migraciones de datos, salvo mover el motivo de las órdenes cerradas (punto 18).

## Enfoques

- **A (elegido por el usuario):** corregir los menores con efecto para el usuario y documentar el resto en `docs/pendientes.md`. Es una entrega de pulido de tamaño normal.
- **B:** A más el selector de artículos con búsqueda en todas las pantallas. Descartado: toca muchas pantallas y es una entrega en sí misma.
- **C:** solo los de producción. Descartado: deja los de lotes, que son los que más molestan en el uso diario.

## Se corrige

### Lotes y series (E61 y E61b)

1. **Anular documentos anteriores al control de lote.** Hoy, si un artículo pasó a controlar lote o serie después de un movimiento, anular ese documento da "Indique el lote de X", que confunde.
   - **Decisión del usuario (opción B):** se sigue sin permitir esa anulación, pero con un mensaje claro: "El documento es anterior al control de lote de X: no se puede anular. Regularice con un inventario."
   - El caso se detecta cuando una anulación (`anulaAId`) de un artículo con control de lote o serie revierte un movimiento original sin `loteId`.
   - Por qué: el control solo se activa con stock en cero, así que permitirla dejaría stock sin lote y la suma de los lotes no coincidiría con la existencia del artículo.
2. **Borrador eliminado.** Eliminar un borrador de factura de venta borra también sus lotes guardados (`ComprobanteVentaRenglonLote`), igual que ya pasa al modificarlo.
3. **Compra desde una recepción que no movió stock.** La API ya acepta lotes en ese caso (la recepción se hizo antes de que el artículo controlara stock). La pantalla de la factura de compra muestra el botón de lotes en esos renglones. Para eso, los renglones de recepción pendientes de facturar dicen si movieron stock.
4. **Aviso "Se cambió el lote" falso.** Si un renglón guardó el mismo lote dos veces, al emitir se suman por lote antes de comparar. Mismo lote y misma cantidad total: sin aviso.
5. **Permiso de la propuesta de lotes.** `GET /stock/lotes/propuesta` acepta cualquiera de estos permisos: `stock.ver`, `stock.operar`, `venta.emitir`, `pedido.gestionar`, `fc.crear`. Un usuario que solo tiene ventas ya no ve el error en la ventana de lotes.
6. **Textos de series.** Los mensajes de saldo y de salidas de un artículo con serie dicen "El número de serie S1 de X…" y no "El lote S1 de X…". La ventana de lotes de la factura de compra se titula con el código del artículo, no con la descripción del renglón.
7. **Costo en los informes de ventas.** Cuando un renglón de remito salió en varios lotes, los informes de ventas toman el costo unitario ponderado de todas sus salidas (suma de importes sobre suma de cantidades), no el de una sola.
8. **Nota de crédito de compra con un lote vacío.** Un lote sin `loteId` ni `codigo` da 400 "Indique el lote de X", no un 500.
9. **Inventario de series mandado como lotes.** Si en un inventario de un artículo con serie llegan `lotes` y no `series`, se toman como las series contadas (`loteId` o `codigo`), en vez de dar de baja todas.
10. **Cantidad contada contra lotes.** En el inventario por lote o serie, si el renglón trae `cantidadContada` y no coincide con la suma de los lotes contados, da 400 "Los lotes de X suman N y el renglón M".
11. **Serie inexistente.** Todo mensaje de serie o lote inexistente nombra el código y el artículo, nunca un id. Una prueba lo fija en el remito, el inventario y la devolución.

### Costo por depósito (E62)

12. **Apertura por depósito.** La valuación devuelve y muestra la apertura por depósito solo con el costo por depósito encendido. *(Decisión mía)* Cuenta la casilla actual, no la que regía a la fecha de la valuación; apagada, `depositos` vuelve vacío.
13. **Prueba de punta a punta.** La prueba de costo por depósito apaga la casilla al terminar, para no dejar la base compartida en otro estado.

### Producción (E63)

14. **Filtros del listado de órdenes.** El estado se valida contra los estados reales (`Object.hasOwn`) y `articuloId` como uuid. Un filtro inválido da 400, no 500.
15. **Insumos que no están en la orden.** En *Terminar*, un insumo que no es renglón de la orden da 400 "El insumo X no está en la orden".
16. **Decimales.**
    - Las cantidades de fórmulas, órdenes y partes admiten hasta 4 decimales; `cantidadPorUnidad`, hasta 6.
    - Más decimales dan 400 "Use hasta N decimales".
    - Una `cantidadPorUnidad` que redondeada da 0 se rechaza.
    - *(Decisión mía)* La que sale de una fórmula se valida al guardar la fórmula y al crear la orden, con el mismo cálculo: 400 "El insumo X da 0 por unidad: aumente su cantidad o reduzca la cantidad base". El planificado en 0 no se rechaza (es informativo).
17. **Cuenta de conversión.** Si viene, se valida siempre que sea una cuenta imputable de la empresa, aunque el costo sea 0.
18. **Motivo de cierre.**
    - Columna nueva `motivoCierre` en la orden.
    - *Cerrar* la usa, y *Anular* sigue usando `motivoAnulacion`.
    - El detalle muestra los dos.
    - Es la única migración de la entrega: agrega la columna.
    - *(Decisión mía)* La misma migración pasa el motivo de las órdenes hoy *Cerradas* de `motivoAnulacion` a `motivoCierre`, y deja `motivoAnulacion` en nulo. Es la única actualización de datos de la entrega.
19. **Pantallas de producción.**
    - Activar o desactivar una fórmula muestra el error si falla.
    - Los botones que operan solo se ven con `stock.operar`: *Nueva fórmula*, *Editar*, *Activar*, *Nueva orden*, *Terminar*, *Cerrar*, *Anular* y anular parte.
20. **Fórmula duplicada en simultáneo.** Dos altas simultáneas para el mismo producto: la segunda da "El producto ya tiene fórmula", no el 409 genérico.

### Limpieza

21. **Nombres de movimientos.** `NOMBRE_MOVIMIENTO` de la web no se usa en ninguna parte: se borra. El rótulo de la devolución al proveedor en el Kardex ya quedó resuelto en la E61.

## Se documenta, sin cambiar

Se agregan a `docs/pendientes.md`, sección 5 (decisiones que podrían revisarse) o como pendiente:

- **Propuesta de lotes antes del bloqueo.** Se calcula antes de bloquear el artículo: con dos remitos simultáneos, el segundo da 400 y se reintenta. No corrompe datos.
- **Devolución de una factura mixta.** Si la factura tiene renglones directos y desde remito, el descuento también toca el renglón de remito (criterio conservador).
- **Inventario de una serie en −1.** Hay que inventariar primero el otro depósito.
- **Fecha de la reclasificación.** Al encender el costo por depósito, la reclasificación lleva la fecha del día. Los detalles internos del ajuste repartido (`Resultado.id`, la lectura de la configuración por movimiento) no se tocan.
- **Costo de conversión con insumos manuales.** Con insumos manuales y fórmula activa se copia el costo de conversión de la fórmula. Es la regla, y queda escrita.
- **Tope de 200 artículos.** Varias pantallas cargan hasta 200 artículos (remito de devolución, producción y otras): pendiente del selector con búsqueda.
- **Código del COT.** Ya estaba en pendientes.

## Restricciones

- Cada corrección con una prueba que falla primero (API con jest y supertest; web con vitest).
- Mensajes en castellano, con el mismo estilo que los existentes.
- La única migración es la columna `motivoCierre`, con el traspaso del motivo de las órdenes cerradas. Va en su propia migración y se aplica a `gestion`, `gestion_test` y `gestion_mig`.

## Lo que queda al constructor

- Cómo agrupar las correcciones en tareas: sugerencia, lotes de API, lotes de web e informes, costo por depósito y limpieza, producción.
- Dónde poner la verificación de decimales: un helper zod compartido, si ayuda.
- Cómo exponer "movió stock" en los renglones de recepción pendientes, siempre que la grilla de compras lo pueda leer.
