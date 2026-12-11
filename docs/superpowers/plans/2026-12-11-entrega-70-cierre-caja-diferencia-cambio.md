# Entrega 70: cierre de caja y diferencia de cambio de tesorería — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un arqueo puede cerrar la caja hasta su fecha, con detalle de billetes, reapertura y bloqueo de movimientos. Además, las cuentas de tesorería en moneda extranjera se valúan en pesos con un asiento de diferencia de cambio.

**Architecture:** Se extiende `Arqueo` y `CajasService`, con un bloqueo en `tesoreria-comun` igual al de `verificarFechaAbierta` de bancos. Se agrega `DiferenciaCambioService` en `tesoreria/operaciones`, con el modelo `AjusteCambioTesoreria`. En la web, la página de arqueo se amplía y se agrega `DiferenciaCambioPage`.

**Tech Stack:** NestJS 11, Prisma 6, Postgres, Zod, React 19, Mantine 7, TanStack Query 5, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-entrega-70-cierre-caja-diferencia-cambio-design.md`

## Global Constraints
- Los mensajes van en español, tal como figuran en el spec.
- Los tests de API se corren con jest `--runInBand`.
- La migración se crea con `prisma migrate diff` contra `gestion_shadow` antes de crear el directorio.
- Permisos: ver con `tesoreria.ver`; generar, cerrar, reabrir y anular con `tesoreria.operar`.

## Review Focus
- Con la caja cerrada, una anulación que toca movimientos de esa caja (ingreso, OP, transferencia) debe rechazarse con 400 sin dejar nada a medias.
- Un arqueo con fecha pasada toma el saldo a esa fecha, no el saldo total.
- Si un cierre fue reabierto, se puede volver a cerrar en esa fecha o en una anterior.
- Una cuenta contable compartida entre ARS y USD (el caso de los helpers de test) va con aviso y sin ajuste.
- Al anular un ajuste de cambio dos veces, la segunda devuelve 400.

---

### Task 1: Cierre de caja (API)

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (Arqueo), new migration `20270111090000_cierre_caja_diferencia_cambio` (it also carries Task 2's model; Task 2 adds its own migration if it is done separately; Ruling allowed)
- Modify: `apps/api/src/tesoreria/operaciones/{tesoreria-comun.ts,cajas.service.ts,dto.ts,bancos-cajas.controller.ts}`
- Test: `apps/api/test/tesoreria-cierre-caja.e2e-spec.ts`

**Interfaces:**
- Produces: `verificarCajaAbierta(tx, cajaId, fecha)` in tesoreria-comun (it locks the Caja and throws 400 `La caja está cerrada hasta dd/mm/aaaa`), called from `registrarMovimiento` (cajaId) and from `anularMovimientos`, once per caja of the affected movements. `esquemaArqueo` gains `cierra?: boolean` and `denominaciones?: {valor:number>0, cantidad:int>=0}[]`. Endpoints `GET /tesoreria/arqueos/:id` and `POST /tesoreria/arqueos/:id/reabrir {motivo}`.

- [ ] Step 1: Write the e2e tests (RED):
  - "el cierre bloquea movimientos y anulaciones de la caja hasta su fecha": ingreso 5000 on 2026-11-10. A closing arqueo on 11-12 with contado 5000 returns 201 `cierra: true`. A movimiento de caja on 11-12 returns 400 `La caja está cerrada hasta 12/11/2026`. One on 11-13 returns 201. Annulling the 11-10 ingreso returns 400 with the same message, and the ingreso stays confirmed. The other caja (cajaRos) is not blocked.
  - "denominaciones deben sumar el contado": `[{valor:1000,cantidad:4},{valor:500,cantidad:2}]` with contado 5000 returns 201; with contado 4900 returns 400 `El contado no coincide con el detalle de billetes y monedas`.
  - "no se cierra en fecha ya cerrada; reabrir solo el último": a second closing on 11-12 returns 400 `La caja ya está cerrada hasta 12/11/2026`. With closings on 11-12 and 11-14, reopening the first returns 400 `Solo se puede reabrir el último cierre de la caja`. Reopening the second without a motivo returns 400; with a motivo it returns 201 with `reabiertoEn` set, and after that a movimiento on 11-13 is allowed.
  - "saldo del sistema a la fecha del arqueo": with an ingreso on 11-10 for 5000 and another on 11-20 for 1000, an arqueo on 11-15 has `saldoSistema` '5000'.
  - "detalle del período": closings on 11-12 and 11-16. The second one's detalle has `desde` '2026-11-13', `saldoInicial` '5000', and ingresos/egresos/movimientos only from that period, without the arqueo's own difference movement.
- [ ] Step 2: Run `pnpm --filter api exec jest --runInBand test/tesoreria-cierre-caja.e2e-spec.ts`. Expected: FAIL.
- [ ] Step 3: Implement the schema and migration, the DTO, the service, the controller and the lock.
- [ ] Step 4: Run it again. Expected: PASS. Also run `test/tesoreria-bancos-cajas.e2e-spec.ts` and `test/tesoreria-ingresos.e2e-spec.ts`. Expected: PASS.
- [ ] Step 5: Commit `feat(tesoreria): cierre de caja con arqueo, billetes, bloqueo y reapertura (E70)`.

### Task 2: Diferencia de cambio de tesorería (API)

**Files:**
- Modify: `schema.prisma` (`AjusteCambioTesoreria`, plus its migration)
- Create: `apps/api/src/tesoreria/operaciones/diferencia-cambio.service.ts` and `diferencia-cambio.controller.ts`; register both in `tesoreria-operaciones.module.ts`
- Test: `apps/api/test/tesoreria-diferencia-cambio.e2e-spec.ts`

**Interfaces:**
- Produces:
  - `GET /tesoreria/diferencia-cambio?fecha=` → `{ fecha, grupos: {cuentaContableId, cuenta, monedaCodigo, saldoMoneda, cotizacion, valorPesos, saldoContable, ajuste, aviso|null}[] }`
  - `POST /tesoreria/diferencia-cambio {fecha}` → ajuste `{id, numero, asientoId}`
  - `GET /tesoreria/diferencia-cambio/ajustes` → `{items,total}`
  - `POST /tesoreria/diferencia-cambio/ajustes/:id/anular`

- [ ] Step 1: Write the tests (RED). In each one, the USD bank account and the USD cash box get their own accounting accounts, `1.1.01.006` and `1.1.01.007`.
  - "valúa y genera el asiento":
    1. Cotización 1000 on 11-12; a 1000 USD transfer from ARS to the USD bank account (the ledger gets 1,000,000).
    2. Cotización 1100 on 11-30.
    3. The preview at 11-30 shows the 1.1.01.006 group with saldoMoneda '1000', cotizacion '1100', valorPesos '1100000', saldoContable '1000000', ajuste '100000'.
    4. POST returns 201, with an asiento `{1.1.01.006:[100000,0], 4.2.01:[0,100000]}`.
    5. A new preview shows ajuste '0', and a second POST returns 400 `No hay diferencias de cambio para registrar`.
  - "ajuste negativo": cotización 900 → `{5.2.03:[100000,0], 1.1.01.006:[0,100000]}`.
  - "cuenta contable compartida entre monedas": with the default helpers (USD and ARS sharing 1.1.01.002), the group carries the aviso `La cuenta contable la usan cuentas de distinta moneda` and ajuste null, and POST returns 400 `No hay diferencias…`.
  - "anular": anular returns 201 with a reversing asiento; a second anular returns 400 `El ajuste ya está anulado`; the listing shows `anuladoEn`.
  - "sin cotización": a preview with no cotización returns 400 `No hay cotización de USD…`.
  - "permisos": a user with only `tesoreria.ver` gets 403 on POST.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN. Step 5: commit `feat(tesoreria): diferencia de cambio de cuentas y cajas en moneda extranjera (E70)`.

### Task 3: Web, e2e and docs

**Files:**
- Modify: `apps/web/src/tesoreria/BancosCajasPages.tsx` (ArqueoPage)
- Create: `apps/web/src/tesoreria/DiferenciaCambioPage.tsx`
- Modify: `paginas/rutas.tsx` (route `/tesoreria/diferencia-cambio`) and the treasury menu
- Test: `apps/web/src/tesoreria/cierre-caja-70.test.tsx`, `e2e/cierre-caja.spec.ts`
- Modify: `docs/pendientes.md` (item 28 is done; leave what remains)

- [ ] Step 1: Write the web tests (RED):
  - The arqueo with billetes fills in the contado and sends `cierra: true` and `denominaciones`.
  - The «Reabrir» button asks for a motivo and calls `/reabrir`.
  - DiferenciaCambioPage shows the groups and their avisos and calls POST.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN.
- [ ] Step 5: e2e: close the caja from the arqueo page, see «Sí» in «Cierre», then open the «Diferencia de cambio» page.
- [ ] Step 6: Commit `feat(web): cierre de caja y diferencia de cambio (E70)` and `docs: pendiente 28 hecho`.
