# Entrega 66: selector de artículos con búsqueda — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cualquier artículo se pueda elegir y tenga sus datos (IVA, lote) en compras, ventas y producción, sin cargar la lista entera cortada en 200.

**Architecture:** `GET /articulos` suma `ids` y `controlaStock`, y pone primero la coincidencia exacta de código. En la web, un componente `SelectorArticulo` busca en el servidor (20 por vez) y un hook `useArticulosPorId` trae por id los artículos de los renglones; ambos comparten una caché por id en TanStack Query. Las pantallas dejan de pedir la lista completa.

**Tech Stack:** NestJS 11 + Prisma 6 (API, jest), React 19 + Mantine 7 + TanStack Query (web, vitest), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-03-entrega-66-selector-articulos-design.md`

## Global Constraints

- Cada cambio con una prueba que falla primero (API jest, web vitest).
- Sin migraciones.
- Mensajes en castellano, con el estilo de los existentes.
- La búsqueda `q` sigue como hoy: código y descripción, sin distinguir mayúsculas, ordenada por código; sin búsqueda sin acentos.
- Etiqueta de cada opción y del elegido: `CÓDIGO - Descripción` (`${codigo} - ${descripcion}`).
- Filtros por pantalla como hoy: pedido, factura de venta y compras solo activos; remito, listas de precios y producción también inactivos; producción solo los que controlan stock.
- Kardex y documentos de stock no cambian.
- Jest nunca en paralelo: `npx jest --runInBand`.

## Review Focus

- Reabrir el selector después de elegir: el texto de búsqueda queda igual a la etiqueta del elegido; no debe buscar ese texto en el servidor (vaciaría la lista), sino mostrar los primeros 20. Prueba en la Tarea 2.
- Renglón guardado con un artículo inactivo o fuera de los primeros 200: se ve `CÓDIGO - Descripción`, no vacío. Prueba en la Tarea 2.
- Comprobante con más de 200 artículos distintos en los renglones: `articulosPorId` parte el pedido en tandas de 200. Prueba en la Tarea 2.
- Vaciar el selector en un renglón de venta deja el renglón como texto libre (`quitarArticulo`), igual que hoy. Prueba en la Tarea 4.
- Quitar la exportación con un artículo inactivo: queda exento (regla E59). Prueba en la Tarea 4.

---

### Task 1: API — filtros `ids` y `controlaStock`, código exacto primero

**Files:**
- Modify: `apps/api/src/articulos/articulos.controller.ts` (`listar`)
- Modify: `apps/api/src/articulos/articulos.service.ts` (`listar`)
- Test: `apps/api/test/articulos.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /api/articulos?ids=<uuid>,<uuid>` → `{ items, total }` con exactamente esos artículos (activos o no), sin paginar. `GET /api/articulos?controlaStock=true` filtra. Con `q`, en la página 1 el artículo cuyo código es igual a `q` (sin distinguir mayúsculas) va primero.

- [ ] **Step 1: Write the failing tests** (en `describe('artículos')`)

```ts
it('E66: ids trae esos artículos sin paginar, aunque estén inactivos o pasen de 200', async () => {
  // crear 205 artículos con prisma.articulo.createMany (empresaId de la sesión), códigos A000..A204; A204 inactivo
  const r = await http.get(`/api/articulos?ids=${idDe('A204')},${idDe('A000')}`);
  expect(r.status).toBe(200);
  expect(r.body.items.map((a) => a.codigo).sort()).toEqual(['A000', 'A204']);
  expect(r.body.items.find((a) => a.codigo === 'A204')).toMatchObject({ activo: false, controlLote: expect.any(String) });
  expect((await http.get('/api/articulos?q=A204&porPagina=20')).body.items[0].codigo).toBe('A204');
});
it('E66: ids inválido → 400 "Artículo inválido"; más de 200 → 400 "Hasta 200 artículos por pedido"', ...);
it('E66: controlaStock=true filtra los que controlan stock', ...);
it('E66: con q, la coincidencia exacta de código va primero', async () => {
  // artículos 'TOR' (descripción 'Tornillo') y 'ATOR' (descripción 'Tor rojo'); q=tor
  expect((await http.get('/api/articulos?q=tor')).body.items[0].codigo).toBe('TOR');
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/api && npx jest --runInBand test/articulos.e2e-spec.ts -t E66`
Expected: FAIL (ids/controlaStock ignorados; 'ATOR' primero).

- [ ] **Step 3: Implement**

Controller: `q` suma `ids?: string; controlaStock?: string`; `ids` se parte por coma, cada uno `esUuid` o 400 `'Artículo inválido'`, más de 200 → 400 `'Hasta 200 artículos por pedido'`. Service `listar(f: {...; ids?: string[]; controlaStock?: string})`: con `ids`, `where = { id: { in: ids } }` sin paginar ni otros filtros; `controlaStock: f.controlaStock === 'true' ? true : undefined`. Coincidencia exacta: si hay `q` y es la página 1, `findFirst({ where: { ...where, codigo: { equals: q, mode: 'insensitive' } } })`; si existe, va primero y se quita de su lugar, recortando a `porPagina`.

- [ ] **Step 4: Run to verify they pass** — mismo comando. Expected: PASS. Luego `npx jest --runInBand test/articulos.e2e-spec.ts` completo: PASS.

- [ ] **Step 5: Commit** `feat(api): artículos por ids, filtro de stock y código exacto primero (E66)`

---

### Task 2: Web — `SelectorArticulo`, `useArticulosPorId`, `articulosPorId`

**Files:**
- Create: `apps/web/src/articulos/SelectorArticulo.tsx`
- Test: `apps/web/src/articulos/SelectorArticulo.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`ids`, `controlaStock`, `q`, `porPagina`, `activo`).
- Produces:
  - `export interface ArticuloElegido { id: string; codigo: string; descripcion: string; alicuotaIva: string; controlLote?: ControlLote; controlaStock: boolean; unidad: string | null; activo: boolean }`
  - `export const etiquetaArticulo = (a: { codigo: string; descripcion: string }) => \`${a.codigo} - ${a.descripcion}\``
  - `export function SelectorArticulo(p: { value: string | null; onChange: (a: ArticuloElegido | null) => void; label?: string; 'aria-label'?: string; soloActivos?: boolean; controlaStock?: boolean; clearable?: boolean; placeholder?: string; disabled?: boolean; size?: MantineSize; w?: number }): JSX.Element` — `soloActivos` por defecto `true`.
  - `export function useArticulosPorId(ids: (string | null | undefined)[]): Record<string, ArticuloElegido>`
  - `export async function articulosPorId(qc: QueryClient, ids: string[]): Promise<Record<string, ArticuloElegido>>`
  - Caché por id: clave `['/articulos', 'id', id]`.

- [ ] **Step 1: Write the failing tests** (fetch con `vi.stubGlobal`, respondiendo según `q`/`ids` de la URL; envoltorio como `ventas/descuentos-cantidad.test.tsx`)

```ts
it('sin escribir muestra los primeros 20 y pide porPagina=20 con activo=true', ...);         // opción 'A000 - Art 0'; URL con porPagina=20&activo=true
it('al escribir busca en el servidor y avisa si hay más', ...);  // escribir 'tor' → URL con q=tor; total 25 → opción deshabilitada 'Hay más resultados: siga escribiendo'
it('al elegir devuelve el artículo completo', ...);               // onChange recibe { id, codigo, alicuotaIva: '10.5', controlLote: 'LOTE', ... }
it('el elegido que no vino en la búsqueda se muestra pidiéndolo por id', ...); // value='z' → pide ids=z → textbox con valor 'Z99 - Inactivo'
it('reabrir después de elegir no busca la etiqueta: muestra los primeros', ...); // tras elegir, ninguna URL con q='A000 - Art 0'
it('soloActivos={false} no manda activo; controlaStock manda controlaStock=true', ...);
it('useArticulosPorId no vuelve a pedir lo que el selector ya dejó en caché', ...);
it('articulosPorId parte en tandas de 200', async () => { /* 201 ids → 2 llamadas, la 2.ª con 1 id; devuelve el mapa con los 201 */ });
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/web && npx vitest run src/articulos/SelectorArticulo.test.tsx`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implement**

`Select` de Mantine con `searchable`, `searchValue`/`onSearchChange` controlados, `useDebouncedValue(busqueda, 300)` y `filter={({ options }) => options}` (el filtro es del servidor). Si la búsqueda es igual a la etiqueta del elegido, se consulta con `q` vacío. Consulta `['/articulos', 'buscar', { q, soloActivos, controlaStock }]` a `/articulos` con `porPagina: 20`. Si `total` supera los resultados, se agrega la opción deshabilitada `{ value: '__mas', label: 'Hay más resultados: siga escribiendo', disabled: true }`. El elegido sale de `useArticulosPorId([value])` y se suma a las opciones si falta. Al elegir: `qc.setQueryData(['/articulos','id',a.id], a)` antes de `onChange(a)`. `useArticulosPorId`: lee la caché por id con `qc.getQueryData`, pide los faltantes con `useQuery(['/articulos', 'ids', faltantes.sort().join(',')])`, que guarda cada uno en la caché por id, y devuelve el mapa armado desde la caché. `articulosPorId` hace lo mismo de forma imperativa, en tandas de 200.

- [ ] **Step 4: Run to verify they pass** — mismo comando. Expected: PASS.

- [ ] **Step 5: Commit** `feat(web): selector de artículos con búsqueda en el servidor (E66)`

---

### Task 3: Compras usa el selector

**Files:**
- Modify: `apps/web/src/compras/datos.ts` (quitar `articulos` de `useMaestrosCompras`)
- Modify: `apps/web/src/compras/GrillaRenglones.tsx` (quitar la prop `articulos` y `ArticuloGrilla`)
- Modify: `apps/web/src/compras/OrdenCompraPage.tsx`, `RecepcionPage.tsx:78`, `FacturaProveedorPage.tsx:91,180`, `devolucion-proveedor.tsx:130-152`
- Test: `apps/web/src/compras/GrillaRenglones.test.tsx`, `apps/web/src/compras/lotes-64.test.tsx`

**Interfaces:**
- Consumes: Task 2 (`SelectorArticulo`, `useArticulosPorId`, `articulosPorId`).
- Produces: `GrillaRenglones` sin prop `articulos`; `useMaestrosCompras()` sin `articulos`.

- [ ] **Step 1: Write the failing tests**

```ts
// GrillaRenglones.test.tsx
it('E66: elegir con el selector completa descripción e IVA', ...);     // fetch → [{id:'a',codigo:'TOR',descripcion:'Tornillo',alicuotaIva:'10.5',...}] → Descripción 'Tornillo', IVA '10.5'
it('E66: el botón Lotes aparece para un artículo que no está en la lista (pedido por id)', ...); // renglón articuloId 'x' (controlLote LOTE) → botón 'Lotes'
// lotes-64.test.tsx
it('E66: la nota de crédito desde una devolución toma la alícuota del artículo pedido por id; sin artículo, 21', ...);
```
Ajustar las pruebas existentes que pasan `articulos={[]}`: quitar la prop.

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/web && npx vitest run src/compras`
Expected: FAIL en las pruebas E66.

- [ ] **Step 3: Implement**

Grilla: `SelectorArticulo` con `aria-label="Artículo"`, `clearable` y `soloActivos`; `useArticulosPorId(renglones.map(r => r.articuloId))` para `BotonLotes` (control y código). `RecepcionPage` y `devolucion-proveedor`: `useArticulosPorId` de los renglones elegidos o de los pendientes. `devolucion-proveedor` usa `SelectorArticulo aria-label={\`Artículo ${i + 1}\`}`. `FacturaProveedorPage.agregarSeleccion` se vuelve `async`: `await articulosPorId(qc, ids)` y luego `?? 21`.

- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/compras` PASS y `npx tsc --noEmit -p .` sin errores.

- [ ] **Step 5: Commit** `feat(web): compras elige artículos con búsqueda (E66)`

---

### Task 4: Grilla de venta, pedido y factura

**Files:**
- Modify: `apps/web/src/ventas/GrillaVenta.tsx` (quitar la prop `articulos` y `ArticuloVenta`)
- Modify: `apps/web/src/ventas/PedidoVentaPage.tsx:30`, `ComprobanteVentaPage.tsx:97,131,164,339`
- Modify: `apps/web/src/ventas/exportacion.tsx` (`restaurarAlicuotas`)
- Test: `ventas/descuentos-cantidad.test.tsx`, `ventas/ventas-revision.test.ts` y las demás de `ventas/` que pasan `articulos` (`ComprobanteVentaPage.test.tsx`, `descuentos.test.tsx`, `percepciones.test.tsx`, `pulido-ventas.test.tsx`)

**Interfaces:**
- Consumes: Task 2.
- Produces: `restaurarAlicuotas(rs: RenglonVentaEditable[], articulos: Record<string, ArticuloElegido>): RenglonVentaEditable[]`. Restaura solo si el artículo está y `activo`; sin artículo, 21 como hoy.

- [ ] **Step 1: Write the failing tests**

```ts
it('E66: restaurarAlicuotas deja exento al artículo inactivo y restaura al activo', () => {
  const rs = [{ ...r, articuloId: 'a', alicuota: 'EXENTO' }, { ...r, articuloId: 'i', alicuota: 'EXENTO' }];
  const out = restaurarAlicuotas(rs, { a: { ...art, id: 'a', alicuotaIva: '10.5', activo: true }, i: { ...art, id: 'i', alicuotaIva: '21', activo: false } });
  expect(out.map((x) => x.alicuota)).toEqual(['10.5', 'EXENTO']);
});
it('E66: la grilla de venta elige con el selector y vaciarlo deja texto libre', ...);  // opción 'AGUA - Agua' vía fetch; luego limpiar → articuloId null, descripción conservada (quitarArticulo)
it('E66: traer un remito a la factura toma la alícuota del artículo pedido por id', ...); // artículo fuera de toda lista → alícuota '10.5'
```
En las pruebas existentes, quitar la prop `articulos` y servir los artículos por fetch.

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/web && npx vitest run src/ventas`
Expected: FAIL en las pruebas E66.

- [ ] **Step 3: Implement**

`GrillaVenta`: `SelectorArticulo aria-label="Artículo" clearable placeholder="Texto libre"`; `onChange(a)` usa `a.descripcion` y `a.alicuotaIva` como hoy, y `null` → `quitarArticulo`. Lotes por `useArticulosPorId`. Las páginas dejan de pedir `/articulos`. `ComprobanteVentaPage`: `agregarPendientes` llama `await articulosPorId(qc, ids de remitos)`; el cambio de exportación también se vuelve `async` y hace `restaurarAlicuotas(renglones, await articulosPorId(qc, ids))`.

- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/ventas` PASS y `npx tsc --noEmit -p .` sin errores.

- [ ] **Step 5: Commit** `feat(web): pedido y factura de venta eligen artículos con búsqueda (E66)`

---

### Task 5: Remito, remito de devolución y listas de precios

**Files:**
- Modify: `apps/web/src/ventas/RemitoPage.tsx:21,79,93-99`, `RemitoDevolucionPage.tsx:57`, `ListasPreciosPage.tsx:51,92`
- Test: `apps/web/src/ventas/remitos-66.test.tsx` (nuevo)

- [ ] **Step 1: Write the failing tests**

```ts
it('E66: remito directo elige un artículo inactivo (soloActivos=false) y completa la descripción', ...); // URL de búsqueda sin activo=
it('E66: remito de devolución muestra Lotes para un artículo pedido por id', ...);        // devolvible con articuloId 'x' controlLote LOTE → botón 'Lotes'
it('E66: listas de precios agrega un artículo elegido con el selector', ...);            // label 'Artículo'; POST con articuloId elegido
```

- [ ] **Step 2: Run to verify they fail** — `cd apps/web && npx vitest run src/ventas/remitos-66.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement**

Remito: `SelectorArticulo soloActivos={false} clearable placeholder="Texto libre" aria-label="Artículo"`, y `useArticulosPorId` de renglones de pedido y directos para `BotonLotes`. Devolución: `controles` desde `useArticulosPorId(devolvibles.map(f => f.articuloId))`. Listas: `SelectorArticulo label="Artículo" soloActivos={false}`.

- [ ] **Step 4: Run to verify they pass** — mismo comando PASS; `npx vitest run src/ventas` PASS.

- [ ] **Step 5: Commit** `feat(web): remitos y listas de precios eligen artículos con búsqueda (E66)`

---

### Task 6: Producción

**Files:**
- Modify: `apps/web/src/produccion/FormulasPage.tsx` (quitar `useArticulosStock`), `OrdenesProduccionPage.tsx`, `OrdenProduccionPage.tsx:27`
- Test: `apps/web/src/produccion/produccion-66.test.tsx` (nuevo), `produccion/permisos-64.test.tsx` si sirve `/articulos`

- [ ] **Step 1: Write the failing tests**

```ts
it('E66: fórmulas busca producto e insumos con controlaStock=true y sin activo', ...);
it('E66: el detalle de la orden muestra Lotes con el control pedido por id', ...);
```

- [ ] **Step 2: Run to verify they fail** — `cd apps/web && npx vitest run src/produccion`. Expected: FAIL.

- [ ] **Step 3: Implement**

`SelectorArticulo controlaStock soloActivos={false}` con las mismas etiquetas de hoy (`Producto`, `Insumo N`). Si la pantalla mostraba código y descripción desde la lista, los toma del `ArticuloElegido` o de `useArticulosPorId`. `OrdenProduccionPage`: `controles` desde `useArticulosPorId` del producto y los insumos.

- [ ] **Step 4: Run to verify they pass** — `npx vitest run src/produccion` PASS; `npx tsc --noEmit -p .` sin errores; `grep -rn "'/articulos'" apps/web/src --include=*.tsx | grep -v test` solo muestra `SelectorArticulo.tsx` y `ArticulosPage.tsx`.

- [ ] **Step 5: Commit** `feat(web): producción elige artículos con búsqueda (E66)`

---

### Task 7: Pruebas de punta a punta y pendientes

**Files:**
- Modify: los `elegir(page, 'Artículo…' | 'Producto' | 'Insumo N', /COD/)` de `cot-arba`, `devolucion-proveedor`, `facturacion-lotes`, `lotes-61b`, `lotes`, `remitos-devolucion`, `reservas-stock`, `rubros-descuentos`, `stock`, `ventas-completas` y `produccion` (`.spec.ts`)
- Modify: `docs/pendientes.md` (marcar el 54 hecho)

- [ ] **Step 1:** En esas llamadas, escribir el código antes de elegir: en cada spec, un `elegirArticulo(page, etiqueta, codigo: string)` que hace click en el textbox, lo llena con `codigo` y elige la opción `new RegExp(codigo)`. Los `elegir` de `stock.spec.ts` sobre el Kardex o los documentos de stock no cambian: esas pantallas no se tocan.
- [ ] **Step 2: Run**

Run: con una base e2e nueva, desde `e2e/`: `npx playwright test --trace off` (cadena completa).
Expected: todas pasan.

- [ ] **Step 3: Commit** `test(e2e): elegir artículos escribiendo el código (E66)` y `docs: pendiente 54 hecho`
