# Entrega 77 — Presupuesto patrimonial, financiero y aprobación (diseño)

Primera mitad del pendiente 35. La segunda (moneda de hoy, por artículo o cliente) va en la E78. Las decisiones son mías, según el ritmo acordado.

## Objetivo

Hoy el presupuesto solo admite cuentas de resultados y cualquiera con permiso lo edita y lo marca vigente. Esta entrega agrega:

1. **Cuentas patrimoniales** en el presupuesto (activo, pasivo y patrimonio neto).
2. **Balance presupuestado** al cierre de un mes.
3. **Presupuesto financiero**: saldo de disponibilidades mes a mes, presupuestado contra real.
4. **Circuito de aprobación**: borrador → presentado → aprobado (o rechazado), con segregación.

## 1. Líneas patrimoniales

- Una línea puede ser de cualquier cuenta imputable *(antes: solo resultados)*.
- En las patrimoniales el importe es la **variación neta del mes en signo natural**: activo = debe − haber; pasivo y PN = haber − debe. Puede ser negativo. En las de resultados sigue sin admitir negativos ("No puede ser negativo" → 400 "La cuenta X no admite importes negativos").
- La grilla devuelve `tipo` INGRESO / EGRESO como hoy, y ACTIVO / PASIVO / PATRIMONIO_NETO para las nuevas. Los totales de ingresos, egresos y resultado siguen contando solo las de resultados.
- La comparación contra real existente sigue siendo solo de resultados.

## 2. Balance presupuestado — `GET /presupuestos/:id/balance?mes=AAAA-MM`

- Por cada cuenta patrimonial con saldo real inicial o con líneas: saldo inicial (real de la apertura del ejercicio: asientos de tipo APERTURA), variación presupuestada acumulada hasta el mes, **saldo presupuestado** y **saldo real** al cierre del mes (excluye CIERRE y REFUNDICION), desvío.
- Agrupado en activo, pasivo y PN, con totales.
- Resultado presupuestado acumulado (de las líneas de resultados) como renglón del PN.
- **Control**: activo − pasivo − PN − resultado presupuestado. Distinto de cero = el presupuesto patrimonial no cierra con el de resultados (aviso, no error).
- `mes` por defecto: el último del ejercicio. Mes fuera del ejercicio → 400.

## 3. Presupuesto financiero — `GET /presupuestos/:id/financiero?rubroEfectivo=1.1.01`

- Disponibilidades = cuentas de activo descendientes de `rubroEfectivo` (como el flujo de efectivo de la E73).
- Por mes del ejercicio: saldo inicial presupuestado, variación presupuestada (suma de las líneas de esas cuentas), saldo final presupuestado; saldo final real (hasta el mes, solo meses hasta hoy); desvío.
- El saldo inicial del primer mes es el real de apertura.
- Avisos: "Saldo presupuestado negativo en MM/AAAA" por cada mes con saldo final < 0.

## 4. Circuito de aprobación

- `Presupuesto.estado`: BORRADOR, PRESENTADO, APROBADO, RECHAZADO; más presentadoPor/En, aprobadoPor/En, motivoRechazo.
- Permiso nuevo `presupuesto.aprobar` ("Aprobar presupuestos"); se agrega al rol Contador del demo.
- Acciones:
  - `POST :id/presentar` (presupuesto.editar): desde BORRADOR o RECHAZADO.
  - `POST :id/aprobar` (presupuesto.aprobar): desde PRESENTADO. Quien lo presentó no puede aprobarlo: 400 "No puede aprobar un presupuesto que presentó" (superadmin incluido, como en fondos fijos).
  - `POST :id/rechazar {motivo}` (presupuesto.aprobar): desde PRESENTADO → RECHAZADO.
  - `POST :id/reabrir {motivo}` (presupuesto.aprobar): desde APROBADO → BORRADOR; deja de ser vigente.
- Solo se editan (líneas, importación, repartir, desde real, nombre) los BORRADOR y RECHAZADO: 400 "Solo se modifican presupuestos en borrador".
- **Vigente**: solo un APROBADO: 400 "Solo un presupuesto aprobado puede ser vigente".
- Eliminar: no se elimina un APROBADO ni un PRESENTADO.
- Auditoría de cada transición.
- **Migración**: los presupuestos existentes vigentes pasan a APROBADO y el resto queda BORRADOR.

## Web

- Presupuestos: columna Estado; botones Presentar / Aprobar / Rechazar / Reabrir según estado y permiso; edición deshabilitada fuera de borrador; el selector de cuentas admite patrimoniales.
- Páginas nuevas "Balance presupuestado" y "Presupuesto financiero" (menú de Presupuestos).

## Pruebas

- API: línea patrimonial con negativo; resultados negativos rechazados; balance con control cero cuando cuadra y distinto de cero si no; financiero con saldo negativo y aviso; circuito completo con segregación, bloqueo de edición, vigente solo aprobado, reabrir.
- Web: estado y botones; balance presupuestado.
- E2E: abrir el balance presupuestado.
