# Entrega 67: selector de clientes y proveedores con búsqueda

## Intención

Las pantallas que eligen un cliente o un proveedor cargan la lista entera de terceros, y la API corta en 200 por pedido. Con más de 200 clientes o proveedores, los que quedan afuera no se pueden elegir. Además, varias pantallas toman de esa lista los datos del elegido: la condición de IVA (que decide la letra), los días de pago (que deciden el vencimiento) y si es del exterior (que decide la exportación). Es el mismo problema que la entrega 66 resolvió para los artículos, y queda anotado como pendiente en `docs/pendientes.md` (punto 54).

Esta entrega reemplaza esas listas por un **selector que busca en el servidor**, con el mismo comportamiento que el selector de artículos. Los datos del elegido se piden por id.

## Objetivos, no objetivos y antiobjetivos

- **Objetivos**
  - Cualquier cliente o proveedor se puede elegir en las pantallas listadas, tenga la empresa 50 o 50.000.
  - La letra, el vencimiento y la exportación se calculan con los datos del elegido, aunque no esté entre los primeros 200.
  - Un solo componente para elegir un tercero, y una variante para elegir varios (facturación por lotes).
- **No objetivos**
  - El ABM de terceros, que ya pagina y busca.
  - Tablas que listan clientes como resultado de un informe (agenda de cobranzas, saldos): no son selectores.
  - Selectores de otras cosas con tope (vendedores, cuentas, transportistas).
- **Antiobjetivos**
  - Que elegir un cliente o proveedor sea más lento o requiera más pasos en el uso diario con pocos terceros.
  - Que un comprobante guardado muestre un tercero vacío porque no vino en la búsqueda.
  - Cambiar la letra, el vencimiento, la exportación o el vendedor que se proponen hoy al elegir un cliente.

## Enfoques

- **A (elegido por el usuario): selector con búsqueda en el servidor**, el mismo modelo que la entrega 66, con los datos del elegido pedidos por id.
- **B: subir el tope.** Descartado: con miles de terceros las pantallas se ponen lentas y el problema vuelve.

## Diseño

### 1. API

- `GET /terceros` suma el filtro `ids`, una lista de ids separados por coma, hasta 200. Devuelve esos terceros sin importar la página ni otros filtros. Un id inválido da 400 "Tercero inválido". Más de 200 da 400 "Hasta 200 terceros por pedido".
- La búsqueda `q` sigue como hoy: razón social, nombre de fantasía, CUIT y código, ordenada por razón social.
- Permiso: el de hoy (`tercero.ver`).

### 2. Componente `SelectorTercero` (web)

- **Mismo comportamiento que `SelectorArticulo`:**
  - al abrirlo sin escribir, muestra los primeros 20;
  - al escribir, busca en el servidor con una pausa de 300 ms y muestra hasta 20 resultados; si hay más, una última línea dice "Hay más resultados: siga escribiendo";
  - el elegido se ve siempre, aunque no esté en los resultados, porque se pide por id;
  - al reabrirlo después de elegir, muestra los primeros 20 y no busca el texto del elegido;
  - los datos por id se piden en un solo pedido por pantalla y se vuelven a pedir si se edita el tercero en el ABM.
- **Etiqueta de cada opción:** la razón social, como hoy. Las pruebas de punta a punta que eligen por razón social siguen encontrándolo.
- **Al elegir**, devuelve el tercero completo, para que la pantalla calcule la letra, el vencimiento y lo demás como hoy.
- **Props:**
  - `tipo`: `cliente` o `proveedor`;
  - `soloActivos`;
  - las de Mantine que ya usan las pantallas (etiqueta, ancho, `clearable`, `disabled`, `withAsterisk`).
- **Variante para varios (`SelectorTerceros`):** para facturación por lotes. Elige varios clientes con la misma búsqueda. Sin ninguno elegido sigue significando "Todos", como hoy.
- *(Decisión mía)* Se arma sobre lo mismo que `SelectorArticulo`. La parte común (búsqueda con pausa, caché por id con pedidos juntados, opción "Hay más resultados") se separa en un módulo compartido, para no copiarla.

### 3. Pantallas que cambian

- **Ventas** (hoy usan `useClientes`, sin filtro de activos): pedido, factura, remito, remito de devolución, recibo, aplicación, facturación por lotes, y las consultas de comprobantes, pendientes y cuenta corriente.
- **Compras y pagos** (hoy usan `useMaestrosCompras`, solo activos): orden de compra, recepción, factura del proveedor, devolución al proveedor (alta y consulta) y orden de pago.
- **Consultas de compras** (`useProveedores`, todos).
- **Tesorería:** ingreso de valores (clientes).
- **Comisiones:** el proveedor del vendedor.
- *(Decisión mía)* Cada pantalla conserva el filtro de hoy: compras, pagos y comisiones (proveedor del vendedor) solo activos; ventas, consultas y tesorería todos.
- Las listas completas (`useClientes`, `proveedores` y `opcionesProveedor` de `useMaestrosCompras`, `useProveedores`) dejan de existir.

## Restricciones

- Cada cambio con una prueba que falla primero (API jest, web vitest). Una prueba de API y una de web fijan el caso de más de 200 terceros.
- Las pruebas de punta a punta existentes siguen pasando. Si alguna elige un tercero que ya no aparece entre los primeros 20 sin escribir, se cambia para que escriba la razón social antes de elegir.
- Sin migraciones.
- Mensajes en castellano, con el estilo de los existentes.

## Lo que queda al constructor

- Cómo se separa la parte común con `SelectorArticulo`, siempre que las pruebas de la entrega 66 sigan pasando.
- Cómo se arma la variante para varios sobre Mantine (`MultiSelect` o `TagsInput` con datos remotos).
- Cómo se reparte el cambio en tareas.
