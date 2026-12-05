# Entrega 67: selector de clientes y proveedores — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cualquier cliente o proveedor se pueda elegir (y sus datos lleguen a la letra, el vencimiento y la exportación) sin cargar la lista entera cortada en 200.

**Architecture:** `GET /terceros` suma `ids`. La lógica de `SelectorArticulo` (búsqueda con pausa, caché por id con pedidos juntados, opción "Hay más resultados") pasa a una fábrica genérica `crearSelectorRemoto`. Sobre ella se arman `SelectorArticulo` (sin cambio de comportamiento) y `SelectorTercero`/`SelectorTerceros`. Las pantallas dejan de usar `useClientes`, `useProveedores` y los proveedores de `useMaestrosCompras`.

**Tech Stack:** NestJS 11 + Prisma 6 (jest), React 19 + Mantine 7 + TanStack Query 5 (vitest), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-entrega-67-selector-terceros-design.md`

## Global Constraints

- Cada cambio con una prueba que falla primero (API jest `--runInBand`, web vitest). Jest nunca en paralelo.
- Sin migraciones. Mensajes en castellano con el estilo de los existentes.
- Etiqueta de cada opción de tercero: la razón social.
- Filtros por pantalla como hoy: compras, pagos y comisiones solo activos; ventas, consultas y tesorería todos.
- Las pruebas de `SelectorArticulo` de la entrega 66 siguen pasando sin cambios.

## Review Focus

- Factura o pedido abiertos con un cliente ya elegido que no vino en la búsqueda: la letra, el vencimiento y la exportación salen de sus datos pedidos por id. Prueba en la Tarea 4.
- Proveedor inactivo en una orden de compra guardada (pantalla de solo activos): se ve su razón social, no vacío. Prueba en la Tarea 3.
- Facturación por lotes: quitar todos los clientes elegidos vuelve a "Todos". Prueba en la Tarea 5.
- Consultas con cliente opcional: vaciar el selector quita el filtro. Prueba en la Tarea 5.
- Más de 200 terceros distintos pedidos por id en una pantalla: un pedido por tanda de 200. Prueba en la Tarea 3.

---

### Task 1: API — filtro `ids` en terceros

**Files:**
- Modify: `apps/api/src/terceros/terceros.controller.ts` (`listar`), `apps/api/src/terceros/terceros.service.ts` (`FiltroTerceros`, `listar`)
- Test: `apps/api/test/terceros.e2e-spec.ts`

**Interfaces:**
- Produces: `GET /api/terceros?ids=<uuid>,<uuid>` → `{ items, total }` con esos terceros (activos o no, de cualquier tipo), sin paginar.

- [ ] **Step 1: Write the failing tests**

```ts
it('E67: ids trae esos terceros sin paginar, aunque estén inactivos o pasen de 200', async () => {
  // 205 terceros con prisma.tercero.createMany (esCliente, razonSocial 'C000'..'C204'; C204 inactivo)
  const r = await http.get(`/api/terceros?ids=${idDe('C204')},${idDe('C000')}`);
  expect(r.status).toBe(200);
  expect(r.body.items.map((t) => t.razonSocial).sort()).toEqual(['C000', 'C204']);
  expect(r.body.items.find((t) => t.razonSocial === 'C204').activo).toBe(false);
});
it('E67: ids inválido → 400 "Tercero inválido"; más de 200 → 400 "Hasta 200 terceros por pedido"', ...);
```

- [ ] **Step 2:** `cd apps/api && npx jest --runInBand test/terceros.e2e-spec.ts -t E67` → FAIL.
- [ ] **Step 3: Implement** — igual que `articulos.controller.ts` (E66): partir `ids` por coma, cada uno `esUuid` o 400 `'Tercero inválido'`, más de 200 → 400 `'Hasta 200 terceros por pedido'`; en el servicio, con `ids` el `where` es `{ id: { in: ids } }`, sin paginar.
- [ ] **Step 4:** mismo comando PASS; luego el archivo completo PASS.
- [ ] **Step 5: Commit** `feat(api): terceros por ids (E67)`

---

### Task 2: Fábrica `crearSelectorRemoto`; `SelectorArticulo` sobre ella

**Files:**
- Create: `apps/web/src/abm/selector-remoto.tsx`
- Modify: `apps/web/src/articulos/SelectorArticulo.tsx` (queda como configuración de la fábrica, con la misma API pública)
- Test: `apps/web/src/articulos/SelectorArticulo.test.tsx` (sin cambios; es la red de seguridad)

**Interfaces:**
- Produces:
```ts
export interface PropsSelectorRemoto { label?: string; 'aria-label'?: string; clearable?: boolean; placeholder?: string; disabled?: boolean; withAsterisk?: boolean; size?: MantineSize; w?: number; mb?: string }
export function crearSelectorRemoto<T extends { id: string }>(cfg: { ruta: string; etiqueta: (t: T) => string }): {
  porId: (qc: QueryClient, ids: string[]) => Promise<Record<string, T>>;
  usePorId: (ids: (string | null | undefined)[]) => Record<string, T>;
  Selector: (p: PropsSelectorRemoto & { value: string | null; onChange: (t: T | null) => void; filtros?: Record<string, string | undefined> }) => JSX.Element;
  SelectorVarios: (p: PropsSelectorRemoto & { value: string[]; onChange: (ids: string[]) => void; filtros?: Record<string, string | undefined> }) => JSX.Element;
}
```
  Caché por id: `[cfg.ruta, 'id', id]`; búsqueda: `[cfg.ruta, 'buscar', { q, ...filtros }]` con `porPagina: 20`; pedidos por id juntados por `QueryClient` y `ruta`, en tandas de 200; `staleTime` 30 s.
- `SelectorArticulo` mantiene `ArticuloElegido`, `etiquetaArticulo`, `SelectorArticulo` (props `soloActivos` → `filtros.activo`, `controlaStock` → `filtros.controlaStock`), `useArticulosPorId`, `articulosPorId`.

- [ ] **Step 1:** Mover la lógica a la fábrica (refactor sin cambio de comportamiento: la red son las 10 pruebas de la E66). `SelectorVarios` se prueba en la Tarea 3.
- [ ] **Step 2:** `cd apps/web && npx vitest run src/articulos src/compras src/ventas src/produccion` → PASS; `npx tsc --noEmit -p .` sin errores.
- [ ] **Step 3: Commit** `refactor(web): selector remoto genérico (E67)`

---

### Task 3: `SelectorTercero` y `SelectorTerceros`

**Files:**
- Create: `apps/web/src/terceros/SelectorTercero.tsx`
- Test: `apps/web/src/terceros/SelectorTercero.test.tsx`

**Interfaces:**
- Consumes: Tarea 2 (`crearSelectorRemoto`), Tarea 1 (`ids`).
- Produces:
```ts
export interface TerceroElegido { id: string; razonSocial: string; cuit: string; condicionIva: CondicionIva; tipoDocumento: string; diasPago: number; vendedorId?: string | null; residenteExterior?: boolean; activo: boolean }
export function SelectorTercero(p: PropsSelectorRemoto & { tipo: 'cliente' | 'proveedor'; soloActivos?: boolean; value: string | null; onChange: (t: TerceroElegido | null) => void }): JSX.Element  // soloActivos por defecto false
export function SelectorTerceros(p: PropsSelectorRemoto & { tipo: 'cliente' | 'proveedor'; soloActivos?: boolean; value: string[]; onChange: (ids: string[]) => void }): JSX.Element
export function useTercerosPorId(ids: (string | null | undefined)[]): Record<string, TerceroElegido>
export function tercerosPorId(qc: QueryClient, ids: string[]): Promise<Record<string, TerceroElegido>>
```

- [ ] **Step 1: Write the failing tests** (fetch con `vi.stubGlobal` que responde según `q`/`ids`, como `SelectorArticulo.test.tsx`)

```ts
it('sin escribir muestra los primeros 20 del tipo pedido', ...);                 // URL con tipo=cliente&porPagina=20, sin activo=; opción 'Cliente 00'
it('soloActivos manda activo=true', ...);
it('el elegido inactivo que no vino en la búsqueda se muestra por id', ...);       // value='z' → textbox 'Proveedor Viejo'
it('al elegir devuelve el tercero completo', ...);                               // onChange con { id, condicionIva, diasPago: 30 }
it('tercerosPorId parte en tandas de 200', ...);                                  // 201 ids → 2 pedidos ids=
it('SelectorTerceros elige varios y quitar todos deja la lista vacía', ...);     // elegir 'Cliente 01' y 'Cliente 02' → onChange(['c1','c2']); vaciar → onChange([])
```

- [ ] **Step 2:** `cd apps/web && npx vitest run src/terceros` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** con `crearSelectorRemoto({ ruta: '/terceros', etiqueta: (t) => t.razonSocial })`; `tipo` → `filtros.tipo`, `soloActivos` → `filtros.activo = 'true'`. `SelectorVarios` sobre `MultiSelect` con `searchable`, `searchValue` controlado y `filter` que no filtra; los elegidos que no están en los resultados se suman a las opciones (pedidos por id).
- [ ] **Step 4:** mismo comando PASS.
- [ ] **Step 5: Commit** `feat(web): selector de clientes y proveedores con búsqueda (E67)`

---

### Task 4: Pedido, factura, remito y remito de devolución

**Files:**
- Modify: `apps/web/src/ventas/PedidoVentaPage.tsx:28,53,80`, `ComprobanteVentaPage.tsx:95,227,302-303`, `RemitoPage.tsx:19,59`, `RemitoDevolucionPage.tsx:52,76`
- Test: `apps/web/src/ventas/clientes-67.test.tsx`

**Interfaces:**
- Consumes: Tarea 3 (`SelectorTercero`, `useTercerosPorId`).

- [ ] **Step 1: Write the failing tests**

```ts
it('E67: factura — elegir un cliente fuera de toda lista completa el vencimiento con sus días de pago', ...); // cliente diasPago 30 servido solo por búsqueda q → 'Vencimiento' = fecha + 30
it('E67: pedido — la letra sale del cliente pedido por id', ...); // cliente CONSUMIDOR_FINAL → letra 'B' visible
```

- [ ] **Step 2:** `cd apps/web && npx vitest run src/ventas/clientes-67.test.tsx` → FAIL.
- [ ] **Step 3: Implement** — `SelectorTercero tipo="cliente" label="Cliente" w={300}` (sin `soloActivos`). `cliente = useTercerosPorId([terceroId])[terceroId ?? '']` donde hoy se hace `clientes.find`. En la factura, el `onChange` usa el `TerceroElegido` recibido (`diasPago`, `residenteExterior`) en lugar de `clientes.find`.
- [ ] **Step 4:** `npx vitest run src/ventas` PASS; `npx tsc --noEmit -p .` sin errores.
- [ ] **Step 5: Commit** `feat(web): pedido, factura y remitos eligen el cliente con búsqueda (E67)`

---

### Task 5: Recibo, aplicación, facturación por lotes, consultas de ventas e ingreso de valores

**Files:**
- Modify: `apps/web/src/ventas/ReciboPage.tsx:30,82`, `AplicacionPage.tsx:37,64`, `FacturacionLotesPage.tsx:122,172`, `ConsultasVentasPages.tsx:12,49,57,108,115,137,152`, `apps/web/src/tesoreria/IngresoValoresPage.tsx:29-31,92`, `apps/web/src/ventas/comun.ts:43-44` (borrar `useClientes`)
- Test: `apps/web/src/ventas/clientes-67b.test.tsx`

- [ ] **Step 1: Write the failing tests**

```ts
it('E67: recibo — elegir el cliente por búsqueda pide sus pendientes', ...);          // GET /ventas/clientes/c9/pendientes
it('E67: facturación por lotes — sin clientes elegidos muestra "Todos"; quitar el último vuelve a "Todos"', ...);
it('E67: consulta de comprobantes — vaciar el cliente quita el filtro', ...);          // última URL de consulta sin terceroId
```

- [ ] **Step 2:** `cd apps/web && npx vitest run src/ventas/clientes-67b.test.tsx` → FAIL.
- [ ] **Step 3: Implement** — `SelectorTercero tipo="cliente"` con las mismas etiquetas, anchos y `clearable` de hoy; facturación por lotes con `SelectorTerceros tipo="cliente" label="Clientes" placeholder={terceroIds.length ? undefined : 'Todos'}`. Borrar `useClientes` y `opcionesClientes`.
- [ ] **Step 4:** `npx vitest run src/ventas src/tesoreria` PASS; `npx tsc --noEmit -p .` sin errores; `grep -rn "useClientes" apps/web/src` vacío.
- [ ] **Step 5: Commit** `feat(web): cobranzas, lotes y consultas eligen el cliente con búsqueda (E67)`

---

### Task 6: Compras, pagos, consultas de compras y comisiones

**Files:**
- Modify: `apps/web/src/compras/datos.ts` (quitar `proveedores` y `opcionesProveedor`), `RecepcionPage.tsx:63`, `FacturaProveedorPage.tsx:66,147`, `OrdenCompraPage.tsx:123`, `devolucion-proveedor.tsx:93,136`, `apps/web/src/pagos/OrdenPagoPage.tsx:86`, `apps/web/src/compras/consultas/comun.tsx:12-35` (quitar `useProveedores`; `SelectProveedor` sobre `SelectorTercero`), `apps/web/src/ventas/ComisionesPages.tsx:144,173`
- Test: `apps/web/src/compras/proveedores-67.test.tsx`

- [ ] **Step 1: Write the failing tests**

```ts
it('E67: SelectProveedor (consultas) busca proveedores sin activo', ...);                 // URL tipo=proveedor, sin activo=
it('E67: factura del proveedor — las letras salen del proveedor pedido por id', ...);   // proveedor MONOTRIBUTISTA con empresa RI → solo letra C (o la regla de letrasValidas)
it('E67: orden de compra busca solo proveedores activos', ...);                          // URL con activo=true
```

- [ ] **Step 2:** `cd apps/web && npx vitest run src/compras/proveedores-67.test.tsx` → FAIL.
- [ ] **Step 3: Implement** — compras y pagos con `SelectorTercero tipo="proveedor" soloActivos` y las props de hoy (`withAsterisk`, `clearable`, `disabled`); `proveedor` de la factura desde `useTercerosPorId`. Comisiones con `soloActivos`. Consultas sin `soloActivos`.
- [ ] **Step 4:** `npx vitest run` (toda la web) PASS; `npx tsc --noEmit -p .` sin errores; `grep -rn "'/terceros', { query" apps/web/src --include=*.tsx | grep -v test` solo en `paginas/TercerosPage.tsx` si corresponde.
- [ ] **Step 5: Commit** `feat(web): compras, pagos y comisiones eligen el proveedor con búsqueda (E67)`

---

### Task 7: Pruebas de punta a punta y pendientes

**Files:**
- Modify: los `elegir(...)` de las specs de `e2e/` cuyo selector es `'Cliente'`, `'Clientes'` o `'Proveedor'`.
- Modify: `docs/pendientes.md` (punto 54: el tope de clientes y proveedores también quedó resuelto).

- [ ] **Step 1:** En cada spec con esas llamadas, el helper `elegir` escribe el texto antes de elegir cuando la etiqueta es `Cliente`, `Clientes` o `Proveedor` y la opción es texto: `fill(opcion)` y luego elegir la opción con ese nombre.
- [ ] **Step 2:** Con base e2e nueva, desde `e2e/`: `npx playwright test --trace off` → todas pasan.
- [ ] **Step 3: Commit** `test(e2e): elegir clientes y proveedores escribiendo (E67)` y `docs: pendiente 54 completo`
