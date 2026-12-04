# Entrega 66: selector de artículos con búsqueda

## Intención

Varias pantallas cargan la lista entera de artículos para el desplegable del renglón. La API corta en 200 por pedido, así que con más de 200 artículos los que quedan afuera no se pueden elegir, y si ya están en un renglón (por ejemplo, desde un remito) no se les pueden cargar lotes porque la pantalla no sabe su control de lote. Es el pendiente 54 (entrega 64).

Esta entrega reemplaza esas listas por un **selector que busca en el servidor**, y hace que las pantallas lean los datos de los artículos que usan (IVA, control de lote, si controla stock) pidiéndolos por id, sin depender de la lista completa.

## Objetivos, no objetivos y antiobjetivos

- **Objetivos**
  - Cualquier artículo activo se puede elegir en las pantallas listadas, tenga la empresa 50 o 50.000 artículos.
  - Los botones de lotes funcionan para cualquier artículo de un renglón, aunque no esté entre los primeros 200.
  - Un solo componente para elegir artículos, usado en todas esas pantallas.
- **No objetivos**
  - Las pantallas de stock (documentos de stock y Kardex) toman los artículos de la consulta de existencias, que no tiene tope. Quedan como están.
  - El selector de proveedores y clientes, que tiene el mismo tope de 200: queda como pendiente aparte.
  - El ABM de artículos, que ya pagina y busca.
- **Antiobjetivos**
  - Que elegir un artículo sea más lento o requiera más pasos en el uso diario con pocos artículos.
  - Que un renglón guardado muestre un artículo vacío o "desconocido" porque no vino en la búsqueda.
  - Cambiar importes, IVA o lotes que se proponen hoy al elegir un artículo.

## Enfoques

- **A (elegido por el usuario): selector con búsqueda en el servidor** en todas las pantallas afectadas, con datos del artículo pedidos por id.
- **B: subir el tope** con una lista liviana de todos los artículos. Descartado: con miles de artículos las pantallas se ponen lentas y el problema vuelve.
- **C: A solo en compras y ventas.** Descartado: deja producción y listas de precios con el tope.

## Diseño

### 1. API

- `GET /articulos` suma dos filtros:
  - `ids`: lista de ids separados por coma, hasta 200, que devuelve esos artículos sin importar la página. Un id inválido da 400 "Artículo inválido".
  - `controlaStock=true`, para producción.
- La búsqueda `q` sigue como hoy: busca en código y descripción sin distinguir mayúsculas, ordenada por código. *(Decisión mía)* No se agrega búsqueda sin acentos: necesitaría una migración y hoy tampoco existe.
- *(Decisión mía)* Los resultados de búsqueda que coinciden exactamente con el código van primero.
- Permiso: el mismo de hoy (`articulo.ver`).

### 2. Componente `SelectorArticulo` (web)

- **Al abrirlo sin escribir:** muestra los primeros 20 artículos activos por código, igual que hoy con pocos artículos.
- **Al escribir:** busca en el servidor con una pausa de 300 ms y muestra hasta 20 resultados; si hay más, una última línea dice "Hay más resultados: siga escribiendo".
- **El artículo elegido** se muestra siempre como "CÓDIGO - Descripción", aunque no esté en los resultados: el componente lo pide por id si no lo tiene.
- **Al elegir** devuelve el artículo completo (id, código, descripción, alícuota de IVA, control de lote, controla stock, unidad), para que la pantalla complete el renglón como hoy.
- **Filtros por prop:** solo activos y solo los que controlan stock. *(Decisión mía)* Cada pantalla conserva el filtro de hoy: pedido y factura de venta y compras, solo activos; remito, listas de precios y producción, todos (activos e inactivos), con los de producción limitados a los que controlan stock.
- **Texto libre:** donde hoy el renglón admite texto libre (venta, compra), el selector se puede vaciar como hoy.
- Accesible por su etiqueta, como los `Select` actuales, para que las pruebas lo encuentren por nombre.

### 3. Datos de los artículos de los renglones

- Un hook `useArticulosPorId(ids)` pide por `ids` los artículos que están en los renglones de la pantalla y los guarda en la caché de consultas.
- Las pantallas que hoy buscan el control de lote o el código en la lista completa (grilla de compras, grilla de venta, remito, remito de devolución, orden de producción) lo toman de ahí.
- Al elegir un artículo en el selector, sus datos entran a la misma caché, así no se piden dos veces.
- **Alícuota al traer pendientes.** Tres lugares toman hoy la alícuota de la lista completa antes de que el artículo esté en un renglón. *(Decisión mía)* Pasan a pedir esos artículos por id en el momento de traerlos:
  - la factura de venta, al traer renglones de remitos: sin artículo encontrado, queda la alícuota de hoy (sin dato);
  - la nota de crédito del proveedor, al traer una devolución: sin artículo encontrado, 21 % como hoy;
  - quitar la exportación de una factura (`restaurarAlicuotas`): solo vuelven a su alícuota los artículos **activos**; un inactivo queda exento como decidió la revisión de la entrega 59.
  Para un artículo que hoy está en la lista, la alícuota propuesta no cambia; para uno fuera de los primeros 200, pasa a ser la suya en vez de la de reserva, que es justamente el error que se corrige.

### 4. Pantallas que cambian

- **Compras:** orden de compra, recepción, factura de proveedor y devolución al proveedor (comparten `useMaestrosCompras` y `GrillaRenglones`).
- **Ventas:** pedido, factura (comparten `GrillaVenta`), remito, remito de devolución y listas de precios (agregar un artículo a la lista).
- **Producción:** fórmulas (producto e insumos), nueva orden (producto e insumos) y detalle de la orden (lotes al terminar).
- La lista completa de artículos deja de cargarse en todas ellas.

## Restricciones

- Cada cambio con una prueba que falla primero (API jest, web vitest). Una prueba de API y una de web fijan el caso de más de 200 artículos.
- Las pruebas de punta a punta existentes que eligen artículos siguen pasando. *(Decisión mía)* Si alguna elige un artículo que ya no aparece en los primeros 20 sin escribir, se cambia para que escriba el código antes de elegir.
- Sin migraciones.
- Mensajes en castellano, con el estilo de los existentes.

## Lo que queda al constructor

- Cómo se arma el componente sobre Mantine (`Select` con `searchable` y datos remotos, o `Combobox`), siempre que se pueda encontrar por su etiqueta y elegir una opción por su texto.
- Cómo se reparte el cambio en tareas.
