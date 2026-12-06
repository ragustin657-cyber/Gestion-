# Entrega 68: aprobación multinivel — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Órdenes de compra y de pago con tramos por monto y niveles de firma sucesivos por rol.

**Architecture:** Un módulo `aprobaciones` en la API guarda los tramos (`TramoAprobacion`, niveles en JSON) y tiene un motor puro (qué circuito le toca a un total, quién puede firmar el nivel actual). Cada orden guarda su circuito en una columna JSON `circuito` (niveles con roles y firmas). OC y OP usan el mismo motor. La web suma un editor de tramos, la sección Firmas y el filtro "para mí" de las bandejas.

**Tech Stack:** NestJS 11, Prisma 6, PostgreSQL, React 19, Mantine 7, TanStack Query 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-06-entrega-68-aprobacion-multinivel-design.md`

## Global Constraints

- Cada cambio con una prueba que falla primero (API jest con `--runInBand`, web vitest).
- Una sola migración de Prisma, sin perder datos: copia el monto límite a un tramo y da circuito de un nivel a las pendientes.
- Las pruebas de punta a punta que aprueban OC y OP siguen pasando.
- Mensajes en castellano, con el estilo de los existentes.
- Multiempresa: `TramoAprobacion` va en `MODELOS_DE_EMPRESA`.

## Review Focus

- Dos personas firman el mismo nivel a la vez: la segunda recibe el error de versión, no una doble firma. Prueba en la Tarea 3.
- Un nivel cuyo rol no tiene ningún usuario activo: la excepción deja firmar al creador en vez de trabar la orden. Prueba en la Tarea 2.
- Editar los tramos con una orden esperando firmas: la orden conserva su circuito. Prueba en la Tarea 3.
- Rechazo en el segundo nivel y nueva confirmación: el circuito arranca de cero, sin firmas viejas. Prueba en la Tarea 3.
- La bandeja "para mí" y los botones del detalle dicen lo mismo que el servidor al firmar (misma función `puedeFirmar`). Prueba en las Tareas 3 y 6.

---

### Task 1: Modelo, migración y configuración de tramos

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (enum `TipoOrdenAprobacion { OC OP }`; `model TramoAprobacion { id, empresaId, tipo, desde Decimal(18,2), niveles Json, @@unique([empresaId, tipo, desde]) }`; `circuito Json?` en `OrdenCompra` y `OrdenPago`; quitar `montoAprobacionOc` y `montoAprobacionOp` de `Empresa`)
- Create: `apps/api/prisma/migrations/20270104090000_aprobacion_multinivel/migration.sql`
- Modify: `apps/api/src/prisma/modelos-empresa.ts` (sumar `TramoAprobacion`)
- Create: `apps/api/src/aprobaciones/aprobaciones.service.ts`, `aprobaciones.module.ts`, `tipos.ts`
- Modify: `apps/api/src/compras/config/config-compras.controller.ts` y `.service.ts`, `apps/api/src/pagos/config/config-pagos.controller.ts` y `.service.ts` (quitar el monto límite; sumar `GET/PUT aprobacion`)
- Modify: `apps/api/src/seed/demo.ts` (tramo desde 1.000.000 de un nivel sin roles para OC y OP, en lugar del monto)
- Modify: los usos del monto límite en las pruebas (`test/helpers.ts:155`, `helpers-pagos.ts:9`, `helpers-tesoreria.ts:32`, `compras-oc`, `pagos-op`, `finanzas-flujo`, `compras-ir`, `compras-revision`, `pagos-pago`, `compras-config`, `pagos-config`)
- Test: `apps/api/test/aprobaciones-config.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `type NivelConfig = { nombre: string; rolIds: string[] }`; `type TramoConfig = { desde: string; niveles: NivelConfig[] }`.
  - `type NivelCircuito = NivelConfig & { firmadoPor?: string; firmadoEn?: string; autoaprobacion?: boolean }`; `type Circuito = NivelCircuito[]`.
  - `AprobacionesService.tramos(tx, tipo): Promise<TramoConfig[]>` (ordenados por `desde`), `reemplazarTramos(tipo, tramos)`.
  - Endpoints: `GET/PUT /api/compras/config/aprobacion` (permiso `compras.config`), `GET/PUT /api/pagos/config/aprobacion` (permiso `retenciones.config`). PUT recibe `{ tramos: TramoConfig[] }` y devuelve la lista guardada.
  - Helper de pruebas `fijarTramos(prisma, empresaId, tipo, tramos)` y atajo `fijarLimite(prisma, empresaId, tipo, monto)` = un tramo desde `monto` con un nivel sin roles (reemplaza el antiguo `empresa.update({ montoAprobacion… })`).

- [ ] **Step 1: Write the failing tests** (`aprobaciones-config.e2e-spec.ts`)

```ts
it('E68: PUT y GET de tramos de OC, ordenados por desde', ...);       // [{desde:'20000000',niveles:[...]},{desde:'0',...}] → GET devuelve desde '0' primero
it('E68: desde repetido → 400 "Hay dos tramos con el mismo monto desde"', ...);
it('E68: tramo sin niveles → 400 "Cada tramo necesita al menos un nivel"', ...);
it('E68: rol de otra empresa → 400 "Rol inválido"', ...);
it('E68: desde negativo → 400', ...);
it('E68: los tramos de OP son aparte de los de OC', ...);
it('E68: sin permiso compras.config → 403', ...);
```

- [ ] **Step 2:** `npx jest --runInBand test/aprobaciones-config.e2e-spec.ts` → FAIL (404).
- [ ] **Step 3: Implement** schema, migración, servicio, endpoints y `MODELOS_DE_EMPRESA`. La migración, en este orden:
  1. crea el enum, la tabla y las columnas `circuito`;
  2. `INSERT INTO "TramoAprobacion"` un tramo por empresa y tipo con `desde` = monto límite y `niveles` = `[{"nombre":"Aprobación","rolIds":[]}]`;
  3. `UPDATE` de OC y OP en `PENDIENTE_APROBACION` con `circuito` = ese mismo nivel sin firmas;
  4. quita las dos columnas de monto de `Empresa`.
- [ ] **Step 4:** Reemplazar los usos del monto límite en la configuración, el seed y las pruebas por `fijarLimite`. Las órdenes todavía confirman con la regla vieja leyendo los tramos: en esta tarea `confirmar` de OC y OP usa `tramos(tx, tipo)[0]` como si fuera el monto límite (un nivel), para que el resto de la suite siga verde hasta la Tarea 3.
- [ ] **Step 5:** Verificar la migración a mano: en `gestion` (dev) con el seed cargado, `npx prisma migrate deploy` y `SELECT tipo, desde, niveles FROM "TramoAprobacion"` → un tramo OC y uno OP desde 1000000.
- [ ] **Step 6:** `npx jest --runInBand test/aprobaciones-config.e2e-spec.ts test/compras-config.e2e-spec.ts test/pagos-config.e2e-spec.ts test/compras-oc.e2e-spec.ts test/pagos-op.e2e-spec.ts` PASS; `npx tsc --noEmit -p .` sin errores.
- [ ] **Step 7: Commit** `feat(api): tramos de aprobación por empresa y migración del monto límite (E68)`

---

### Task 2: Motor de aprobación (funciones puras)

**Files:**
- Create: `apps/api/src/aprobaciones/motor.ts`
- Test: `apps/api/src/aprobaciones/motor.spec.ts`

**Interfaces:**
- Consumes: `TramoConfig`, `Circuito` (Tarea 1).
- Produces:
  - `circuitoPara(tramos: TramoConfig[], totalPesos: Decimal): Circuito | null` — `null` = se aprueba sola. Tramo = el de mayor `desde` que el total supera; un `desde` 0 toma cualquier total; sin tramos → un nivel sin roles; total ≤ primer `desde` (> 0) → `null`.
  - `nivelActual(c: Circuito): number` (índice del primero sin `firmadoPor`; `-1` si completo).
  - `type Candidato = { usuarioId: string; rolId: string; permisos: string[]; superadmin: boolean }`.
  - `puedeFirmar(args: { circuito: Circuito; creadoPor: string; usuario: Candidato; candidatos: Candidato[]; permiso: string }): { puede: boolean; autoaprobacion: boolean; motivo?: string }` — las reglas de la sección 2 de la especificación, con la excepción "no queda nadie más".

- [ ] **Step 1: Write the failing tests**

```ts
it('circuitoPara: debajo del primer tramo → null; igual al desde → null; lo supera → sus niveles', ...);
it('circuitoPara: tramo desde 0 toma 0; sin tramos → un nivel sin roles', ...);
it('circuitoPara: elige el tramo de mayor desde superado (0, 5M, 20M con 25M → el de 20M)', ...);
it('puedeFirmar: rol del nivel con permiso → sí; otro rol → "No le corresponde firmar este nivel"', ...);
it('puedeFirmar: nivel sin roles → cualquiera con el permiso', ...);
it('puedeFirmar: superadmin firma sin el rol', ...);
it('puedeFirmar: el creador no firma si hay otro candidato → "No puede aprobar una orden creada por usted"', ...);
it('puedeFirmar: quien firmó otro nivel no firma si hay otro candidato → "Ya firmó otro nivel de esta orden"', ...);
it('puedeFirmar: sin otro candidato (excluidos creador y firmantes) → el creador firma con autoaprobacion', ...);
it('puedeFirmar: usuario + superadmin y dos niveles — el superadmin firma el 1; el creador firma el 2 como autoaprobación', ...);
it('puedeFirmar: sin el permiso → no, aunque tenga el rol', ...);
```

- [ ] **Step 2:** `npx jest --runInBand src/aprobaciones/motor.spec.ts` → FAIL.
- [ ] **Step 3: Implement** `motor.ts` (sin Prisma; `Decimal` de `@prisma/client` solo para comparar).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(api): motor de aprobación multinivel (E68)`

---

### Task 3: Órdenes de compra con firmas sucesivas

**Files:**
- Modify: `apps/api/src/aprobaciones/aprobaciones.service.ts` (`candidatos(tx, permiso): Promise<Candidato[]>` — usuarios activos de la empresa con su rol y permisos, y superadministradores; `usuarioActual(tx)`)
- Modify: `apps/api/src/compras/ordenes/ordenes.service.ts` (`confirmar`, `aprobar`, `rechazar`, `obtener`, `listar`), `ordenes.controller.ts` (filtro `paraMi`)
- Test: `apps/api/test/aprobacion-oc.e2e-spec.ts`

**Interfaces:**
- Consumes: motor (Tarea 2), `tramos` (Tarea 1).
- Produces (web): `GET /api/compras/ordenes/:id` suma `circuito: (NivelCircuito & { firmadoPorNombre?: string })[] | null`, `nivelActual: number` y `puedoFirmar: boolean`. `GET /api/compras/ordenes?paraMi=true` devuelve las pendientes cuyo nivel actual puede firmar quien pide, cada una con `nivelActualNombre`. `POST :id/aprobar` firma el nivel actual (mismo cuerpo `{version}`) y devuelve la orden.

- [ ] **Step 1: Write the failing tests**

```ts
it('E68: tramo de 3 niveles por rol — firman en orden y queda APROBADA con aprobadoPor = última firma', ...);
it('E68: después de la firma 1 sigue PENDIENTE_APROBACION con nivelActual 1', ...);
it('E68: un usuario sin el rol del nivel actual → 403 "No le corresponde firmar este nivel"', ...);
it('E68: quien firmó el nivel 1 no firma el 2 si hay otro candidato → 403', ...);
it('E68: rechazar en el nivel 2 vuelve a BORRADOR sin firmas; al confirmar arranca de cero', ...);
it('E68: editar los tramos no cambia el circuito de una orden pendiente', ...);
it('E68: dos firmas con la misma versión → la segunda da el error de versión', ...);
it('E68: total debajo del primer tramo → APROBADA al confirmar, sin circuito', ...);
it('E68: paraMi trae solo las que le toca firmar, con nivelActualNombre', ...);
it('E68: obtener devuelve puedoFirmar según el usuario', ...);
it('E68: cada firma queda en la auditoría con el nivel', ...);
```

- [ ] **Step 2:** `npx jest --runInBand test/aprobacion-oc.e2e-spec.ts` → FAIL.
- [ ] **Step 3: Implement**:
  - `confirmar`: `circuitoPara(tramos, totalPesos)`; `null` → APROBADA como hoy; si no, PENDIENTE con `circuito`.
  - `aprobar`: `puedeFirmar` con los candidatos del permiso `oc.aprobar`; marca el nivel en el JSON; si era el último, APROBADA con `aprobadoPor/aprobadoEn`; todo dentro de `transicion` con la versión. Auditoría `APROBAR` con `{ nivel, autoaprobacion? }`.
  - `rechazar`: exige poder firmar el nivel actual; vuelve a BORRADOR con `circuito: null`.
  - `listar` con `paraMi`: trae todas las pendientes de la empresa (sin paginar en la base), filtra con `puedeFirmar` y pagina en memoria. *(Decisión del plan: las pendientes son pocas; así la bandeja usa la misma regla que la firma.)*
  - Quitar el uso provisorio del primer tramo de la Tarea 1.
- [ ] **Step 4:** `npx jest --runInBand test/aprobacion-oc.e2e-spec.ts test/compras-oc.e2e-spec.ts test/compras-ir.e2e-spec.ts test/compras-revision.e2e-spec.ts` PASS.
- [ ] **Step 5: Commit** `feat(api): órdenes de compra con firmas sucesivas (E68)`

---

### Task 4: Órdenes de pago con firmas sucesivas

**Files:**
- Modify: `apps/api/src/pagos/ordenes/ordenes-pago.service.ts` (`confirmar` línea ~280, `aprobar`, `rechazar`, `obtener`, `listar`), `ordenes-pago.controller.ts`
- Test: `apps/api/test/aprobacion-op.e2e-spec.ts`

**Interfaces:**
- Consumes: lo mismo que la Tarea 3, con permiso `op.aprobar` y tipo `OP`.
- Produces: los mismos campos (`circuito`, `nivelActual`, `puedoFirmar`, `paraMi`, `nivelActualNombre`) en `GET /api/pagos/ordenes/:id` y `GET /api/pagos/ordenes`.

- [ ] **Step 1: Write the failing tests**

```ts
it('E68: OP con tramo de 2 niveles — firman en orden y queda APROBADA', ...);
it('E68: OP con firmas pendientes no entra en un lote de pago masivo', ...);   // POST del lote con esa OP → el error de hoy para órdenes no aprobadas
it('E68: rechazar una OP en el nivel 2 vuelve a BORRADOR sin firmas', ...);
it('E68: paraMi de OP', ...);
```

- [ ] **Step 2:** `npx jest --runInBand test/aprobacion-op.e2e-spec.ts` → FAIL.
- [ ] **Step 3: Implement** igual que la Tarea 3. Si `volverAAprobada` (E65) toca el estado, no toca el `circuito`.
- [ ] **Step 4:** `npx jest --runInBand test/aprobacion-op.e2e-spec.ts test/pagos-op.e2e-spec.ts test/pagos-pago.e2e-spec.ts test/pagos-masivos.e2e-spec.ts` PASS (si el archivo de masivos se llama distinto, el que cubra E65).
- [ ] **Step 5: Commit** `feat(api): órdenes de pago con firmas sucesivas (E68)`

---

### Task 5: Pantalla de tramos

**Files:**
- Create: `apps/web/src/aprobaciones/TramosAprobacion.tsx`
- Modify: `apps/web/src/compras/ConfigComprasPage.tsx` (quitar el campo de monto límite; sumar `<TramosAprobacion ruta="/compras/config/aprobacion" />`), `apps/web/src/pagos/ConfigRetencionesPage.tsx` (lo mismo con `/pagos/config/aprobacion`)
- Test: `apps/web/src/aprobaciones/TramosAprobacion.test.tsx`; ajustar `ConfigRetencionesPage.test.tsx`

**Interfaces:**
- Consumes: `GET/PUT …/aprobacion` (Tarea 1), `GET /api/roles` (lista de roles de la empresa).
- Produces: `TramosAprobacion({ ruta }: { ruta: string })`.

- [ ] **Step 1: Write the failing tests**

```ts
it('E68: muestra los tramos con sus niveles en orden y los roles por nombre', ...);
it('E68: agregar un tramo y un nivel con roles y guardar manda el PUT con { tramos }', ...);
it('E68: un nivel sin roles se muestra como "Cualquiera con permiso de aprobar"', ...);
it('E68: el error del servidor se muestra (desde repetido)', ...);
```

- [ ] **Step 2:** `cd apps/web && npx vitest run src/aprobaciones` → FAIL.
- [ ] **Step 3: Implement** — tabla por tramo: "Desde $" (`NumberInput`), niveles en filas con nombre, roles (`MultiSelect` de roles) y botones subir/bajar/quitar; "Agregar nivel", "Agregar tramo", "Guardar". Ayuda: "Las órdenes hasta el primer monto se aprueban solas. Cada tramo firma en orden."
- [ ] **Step 4:** `npx vitest run src/aprobaciones src/compras src/pagos` PASS; `npx tsc --noEmit -p .` sin errores.
- [ ] **Step 5: Commit** `feat(web): configuración de tramos de aprobación (E68)`

---

### Task 6: Firmas en el detalle y bandejas "para mí"

**Files:**
- Create: `apps/web/src/aprobaciones/Firmas.tsx`
- Modify: `apps/web/src/compras/DetalleOrdenCompra.tsx:28`, `apps/web/src/pagos/DetalleOrdenPago.tsx:29` (botones según `puedoFirmar`; etiqueta), `apps/web/src/compras/OrdenesCompraPage.tsx` y `apps/web/src/pagos/OrdenesPagoPage.tsx` (bandeja con `paraMi`, casilla "Ver todas las pendientes", columna "Nivel"); tipos en `OrdenCompraPage.tsx:19` y `pagos/tipos.ts:8`
- Test: `apps/web/src/aprobaciones/firmas-68.test.tsx`

**Interfaces:**
- Consumes: `circuito`, `nivelActual`, `puedoFirmar`, `paraMi`, `nivelActualNombre` (Tareas 3 y 4).
- Produces: `Firmas({ circuito, nivelActual }: { circuito: NivelCircuitoWeb[] | null; nivelActual: number })`.

- [ ] **Step 1: Write the failing tests**

```ts
it('E68: Firmas muestra cada nivel con quién firmó y cuándo, y "Pendiente" desde el actual', ...);
it('E68: detalle de OC — con puedoFirmar y niveles después, el botón dice "Firmar (Gerente)"; en el último, "Aprobar"', ...);
it('E68: detalle de OC — sin puedoFirmar no hay Aprobar ni Rechazar aunque tenga oc.aprobar', ...);
it('E68: bandeja de OC pide paraMi=true; con "Ver todas las pendientes" pide estado=PENDIENTE_APROBACION sin paraMi', ...);
it('E68: bandeja de OP muestra la columna Nivel', ...);
```

- [ ] **Step 2:** `npx vitest run src/aprobaciones/firmas-68.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** El nombre del botón: nivel actual con niveles después → `Firmar (${nombre})`; si no, "Aprobar" (así las pruebas de punta a punta de un nivel siguen encontrando "Aprobar").
- [ ] **Step 4:** `npx vitest run` (toda la web) PASS; `npx tsc --noEmit -p .` sin errores.
- [ ] **Step 5: Commit** `feat(web): firmas de la orden y bandejas de aprobación por nivel (E68)`

---

### Task 7: Punta a punta y pendientes

**Files:**
- Create: `e2e/aprobacion-multinivel.spec.ts`
- Modify: `docs/pendientes.md` (punto 30 hecho; 12 anotado como bloqueado por certificado y acceso a ARCA)

- [ ] **Step 1:** Spec nueva: el administrador configura un tramo de OC desde 0 con dos niveles (roles del seed que tengan `oc.aprobar`; si el seed no tiene dos, la prueba crea un rol por API), crea y confirma una OC; un usuario del nivel 1 firma desde la bandeja ("Firmar (…)"); el del nivel 2 la ve en su bandeja y la aprueba; el detalle muestra las dos firmas.
- [ ] **Step 2:** Base e2e nueva y, desde `e2e/`, `npx playwright test --trace off` → todas pasan (las existentes sin cambios).
- [ ] **Step 3: Commit** `test(e2e): aprobación de OC en dos niveles (E68)` y `docs: pendiente 30 hecho`
