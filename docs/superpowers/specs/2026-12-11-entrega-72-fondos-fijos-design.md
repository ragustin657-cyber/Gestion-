# Entrega 72 — Fondos fijos con rendición formal (pendiente 29)

## Intención
Hoy un fondo fijo (caja chica) es una caja más: los gastos se cargan de a uno como movimientos de caja y no hay rendición, aprobación ni reposición. Esta entrega formaliza el circuito, con alcance definido por mí (*Decisión mía*) por pedido del usuario de ir rápido:
1. El responsable rinde los gastos con sus comprobantes.
2. Un aprobador los acepta, y recién ahí se contabilizan y salen de la caja.
3. Se repone el fondo por el total rendido desde un banco u otra caja.

## Enfoques considerados
1. **La caja marcada como fondo fijo más una entidad Rendición** (elegido). Reutiliza la caja, el saldo, el arqueo, el cierre y las transferencias internas para la reposición.
2. Un módulo de fondos separado de las cajas: duplica saldo, arqueo y bloqueo.
3. Solo un informe de los movimientos de caja: no tiene aprobación ni control del monto del fondo.

## Diseño
- `Caja` suma `fondoFijo Boolean @default(false)`, `montoFondo Decimal?` y `responsableId Uuid?` (usuario). Se editan desde el ABM de cajas. Un fondo fijo exige monto mayor que 0.
- `RendicionFondo {numero (talonario 'RFF'), cajaId, fecha, estado BORRADOR|PRESENTADA|APROBADA|ANULADA, motivoRechazo?, total, asientoId?, transferenciaId?, creadoPor, aprobadoPor?, aprobadoEn?}` con renglones `RendicionFondoRenglon {fecha, cuentaContableId (imputable), concepto, proveedor?, comprobante?, importe > 0}`.
- Endpoints en `/tesoreria/fondos-fijos/rendiciones`:
  - **Crear y editar** (solo en borrador): `POST` y `PUT :id`. Permiso `tesoreria.operar`. La caja tiene que ser fondo fijo («La caja no es un fondo fijo») y del alcance del usuario.
  - **Presentar:** `POST :id/presentar`. Pasa a PRESENTADA.
  - **Rechazar:** `POST :id/rechazar {motivo}`. Permiso `tesoreria.aceptar`. Vuelve a BORRADOR con el motivo.
  - **Aprobar:** `POST :id/aprobar`. Permiso `tesoreria.aceptar`, y quien aprueba no puede ser quien creó la rendición («No puede aprobar su propia rendición»). Al aprobar:
    - controla que el total no supere el saldo de la caja (`SALDO_INSUFICIENTE`) y que la caja no esté cerrada a la fecha de la rendición;
    - genera un asiento: debe cada cuenta de gasto (agrupado por cuenta), haber la cuenta de la caja;
    - registra un movimiento de tesorería EGRESO por el total (origen `RENDICION_FONDO`, fecha de la rendición);
    - pasa a APROBADA.
  - **Reponer:** `POST :id/reponer {fecha, origen: {cuentaBancariaId | cajaId}}`. Solo si está APROBADA y sin reposición. Crea una transferencia interna por el total hacia la caja del fondo con el servicio existente, y la rendición guarda su id.
  - **Anular:** `POST :id/anular {motivo}`. Solo si está APROBADA y sin reponer («Anule primero la reposición» si ya se repuso). Hace el contraasiento, anula los movimientos con `anularMovimientos` (que respeta el cierre de caja) y la pasa a ANULADA.
  - **Consultar:** `GET` lista filtrable por caja y estado, y `GET :id` el detalle.
- `GET /tesoreria/fondos-fijos` devuelve, por cada caja fondo fijo: monto del fondo, saldo, rendido pendiente de reponer y diferencia = monto − saldo − pendiente. La diferencia no es cero cuando falta efectivo o hay gastos sin rendir.
- Web:
  - una página «Fondos fijos» con el resumen por fondo;
  - la lista de rendiciones con acciones según estado y permisos;
  - el formulario de rendición con renglones;
  - en el ABM de cajas, los campos «Fondo fijo», «Monto del fondo» y «Responsable».

## No incluido
Registrar los comprobantes del fondo como comprobantes de compra (IVA crédito fiscal), adjuntar imágenes de comprobantes y los avisos por correo.
