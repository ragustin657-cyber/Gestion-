# Entrega 60 — Devolución física al proveedor (diseño)

## Intención
Hoy una nota de crédito de compra sobre artículos con stock solo ajusta el costo: la mercadería que vuelve al proveedor se registra aparte como salida manual, desligada de la nota. La entrega 60 la liga: un **remito de devolución al proveedor** saca el stock y queda pendiente de nota de crédito, y la nota de crédito se arma desde él; para el caso simple, la nota de crédito tiene la casilla **Devuelve mercadería**. Ítem 24 de `docs/pendientes.md` (sección 1.3).

## Objetivos
- Remito de devolución al proveedor (**remito R fiscal**, elegido por el usuario): proveedor, punto de venta, depósito, fecha, renglones (artículo, cantidad), observaciones, datos del traslado y COT de ARBA (E57); numeración por punto de venta; sale del stock al costo promedio; asiento Mercadería a acreditar por proveedores (D) / Mercaderías (H); queda *pendiente de nota de crédito* por renglón.
- Nota de crédito de compra desde devoluciones: renglones con origen `DEVOLUCION` que acreditan lo pendiente; su importe cancela la cuenta de tránsito y la diferencia con el costo de salida se reparte entre stock y costo de lo vendido (como hoy las NC/ND con `repartir`).
- Casilla *Devuelve mercadería* en la nota de crédito de compra: sin remito, sale del depósito al confirmar, al costo promedio, con el mismo reparto de la diferencia.
- Consulta de devoluciones al proveedor y pendientes de nota de crédito; anulación.

## No objetivos
- Ligar la devolución a la factura o recepción original (enfoque B descartado).
- Devoluciones de artículos sin control de stock (no hay nada que sacar; se acredita con la NC como hoy).
- Reclamos de calidad, RMA, reposición de mercadería.

## Anti-objetivos
- Que el stock y Mercaderías queden desalineados.
- Acreditar dos veces la misma devolución.

## Enfoques
- **A (elegido): salida al costo promedio y ajuste de la diferencia con la NC**, con cuenta de tránsito, como el resto de las salidas del sistema.
- B: salida al costo de la compra original. Descartado: obliga a buscar la compra y no sirve si la mercadería se mezcló.
- Remito + casilla (elegido por el usuario: pasan las dos situaciones).

## Diseño

### 1. Modelo
*(Decisión mía: se reusa `Remito`, que ya tiene numeración por punto de venta, traslado, COT, PDF, anulación y `cantidadAAcreditar`/`cantidadAcreditada` por renglón; no se crea un modelo aparte.)*
- Enums (migración aparte): `TipoMovimientoStock` agrega `DEVOLUCION_COMPRA`; `TipoRemito` agrega `DEVOLUCION_PROVEEDOR`; `OrigenRenglonCompra` agrega `DEVOLUCION`; `EstadoRemito` agrega `CERRADO` (pendiente cerrado sin nota de crédito).
- `Remito` con `tipo: DEVOLUCION_PROVEEDOR`: `terceroId` es el proveedor; numeración `REMITO_DEVOLUCION_PROVEEDOR` por punto de venta *(como la devolución de ventas de la E54; a verificar si comparte la serie R con los demás remitos)*; renglones con `cantidadAAcreditar = cantidad` y `costoUnitario`/`importe` de la salida (campos nuevos `RemitoRenglon.costoUnitario`, `importe`).
- `ComprobanteCompraRenglon.remitoRenglonId` (devolución al proveedor). `ComprobanteCompra.devuelveMercaderia Boolean @default(false)`.
- COT: origen el depósito, destino el domicilio del traslado (propuesto del domicilio de entrega del proveedor, `Tercero.entrega*`), destinatario el proveedor; igual que un remito de entrega.
- Concepto contable `MERCADERIA_A_ACREDITAR` (por defecto cuenta `1.1.05.003`, si no existe en el plan, la primera de activo corriente de mercaderías; *decisión mía: la cuenta la elige el constructor según el plan existente y se documenta*).

### 2. Remito de devolución
- `POST /api/compras/devoluciones` (el permiso que hoy registra comprobantes de compra) `{ terceroId (proveedor), puntoVentaId, depositoId, fecha, observaciones?, traslado?, renglones: { articuloId, cantidad > 0 }[] ≥ 1 }`; el traslado y el COT funcionan como en los remitos de ventas (estado del COT, *Pedir COT*, pedir al confirmar).
- Validaciones: proveedor activo; artículos con control de stock (`El artículo <código> no controla stock: acredítelo con la nota de crédito`); período abierto; el modo de stock (AVISAR/BLOQUEAR) se aplica como en las salidas.
- Salida con `motor.moverVarios` tipo `DEVOLUCION_COMPRA` al costo promedio; asiento `MERCADERIA_A_ACREDITAR` (D) / `MERCADERIAS` (H) por el importe de la salida; la regularización por stock negativo como en las demás salidas.
- `GET /api/compras/devoluciones` (filtros proveedor, pendientes), `GET :id`, `GET :id/pdf` (remito *Devolución al proveedor*, con el COT), `POST :id/anular` `{ motivo }`: revierte stock y asiento; con renglones acreditados → 400 `La devolución tiene notas de crédito: anúlelas primero`.
- `POST :id/cerrar` `{ motivo }` *(decisión mía: devolución que el proveedor no acredita: repone o rechaza)*: lo pendiente (`cantidadAAcreditar − cantidadAcreditada` × costo de salida) pasa de `MERCADERIA_A_ACREDITAR` a `COSTO_MERCADERIAS_VENDIDAS` con su asiento; estado `CERRADO`; ya no figura en pendientes; no se puede anular después.
- `GET /api/compras/devoluciones/pendientes-acreditar?terceroId=` → renglones con `pendiente = cantidad − cantidadAcreditada`, costo unitario de salida.

### 3. Nota de crédito desde devoluciones
- Renglón de NC de compra `origen: 'DEVOLUCION'` con `devolucionProveedorRenglonId`: solo en `NOTA_CREDITO` del mismo proveedor (`La devolución es de otro proveedor`); cantidad ≤ pendiente (`La cantidad a acreditar (<q>) supera lo pendiente de la devolución (<p>)`); su cuenta contable es `MERCADERIA_A_ACREDITAR`; al confirmar suma `cantidadAcreditada`; al anular la NC, resta.
- Stock al confirmar la NC: no hay movimiento de cantidad. La diferencia entre el importe acreditado en pesos y el costo de salida de esas unidades (`cantidad × costoUnitario`) va a `MERCADERIA_A_ACREDITAR` (para dejarla en cero) contra `repartir` (stock / costo de lo vendido), como las NC/ND de hoy.
- Una NC con renglones `DEVOLUCION` no admite `devuelveMercaderia` (`La mercadería ya salió con la devolución al proveedor`).

### 4. Casilla Devuelve mercadería
- `ComprobanteCompra.devuelveMercaderia` (solo NC, para **toda** la nota: una nota que mezcla devolución y descuento de precio se carga en dos *(decisión mía)*; con depósito obligatorio: `Indique el depósito`). Nunca bloquea por stock insuficiente, ni en modo BLOQUEAR: solo avisa, porque la nota ya la emitió el proveedor *(decisión mía)*. Al confirmar, los renglones con artículo con stock (origen DIRECTO) salen con `DEVOLUCION_COMPRA` al costo promedio; el asiento de stock: Mercaderías (H) por el costo de salida; la diferencia con el importe acreditado (que ya va a Mercaderías por la cuenta del renglón) se reparte con `repartir`. Al anular la NC se revierten.
- Sin la casilla, la NC de compra sigue como hoy (ajuste de costo sin movimiento de cantidad).

### 5. Pantallas
- Compras → *Devolución al proveedor*: proveedor, punto de venta, depósito, fecha, renglones (artículo, cantidad, stock disponible), sección *Traslado* (E57), *Confirmar*, PDF; consulta con estado *Pendiente de NC* / *Acreditada* / *Cerrada* / *Anulada*, columna *COT* con sus acciones y *Cerrar pendiente*.
- Comprobante de compra (NC): botón *Agregar desde devoluciones* (lista de pendientes del proveedor) y casilla *Devuelve mercadería*.

## Restricciones
- Enum nuevo en su propia migración; modelos en `MODELOS_DE_EMPRESA`; desplegar en las tres bases.
- Mensajes exactos de §2–§4.

## Lo que queda al constructor
- Permiso exacto (el que hoy registra comprobantes de compra).
- Código de la cuenta de tránsito según el plan de cuentas de ejemplo.
- Cómo se reusa `repartir` y la regularización de `compras-stock.ts`.
