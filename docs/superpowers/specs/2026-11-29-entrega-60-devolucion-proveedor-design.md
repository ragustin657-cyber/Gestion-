# Entrega 60 — Devolución física al proveedor (diseño)

## Intención
Hoy una nota de crédito de compra sobre artículos con stock solo ajusta el costo: la mercadería que vuelve al proveedor se registra aparte como salida manual, desligada de la nota. La entrega 60 la liga: un **remito de devolución al proveedor** saca el stock y queda pendiente de nota de crédito, y la nota de crédito se arma desde él; para el caso simple, la nota de crédito tiene la casilla **Devuelve mercadería**. Ítem 24 de `docs/pendientes.md` (sección 1.3).

## Objetivos
- Remito de devolución al proveedor: proveedor, depósito, fecha, renglones (artículo, cantidad), observaciones; numeración propia; sale del stock al costo promedio; asiento Mercadería a acreditar por proveedores (D) / Mercaderías (H); queda *pendiente de nota de crédito* por renglón.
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
- Enum `TipoMovimientoStock` agrega `DEVOLUCION_COMPRA` (migración aparte).
- `DevolucionProveedor { id, empresaId, numero (correlativo por empresa), terceroId, depositoId, fecha, estado CONFIRMADA | ANULADA, observaciones, asientoId, asientoAnulacionId, motivoAnulacion, creadoPor, creadoEn, renglones }`, `DevolucionProveedorRenglon { id, devolucionId, orden, articuloId, descripcion, cantidad, costoUnitario, importe, cantidadAcreditada @default(0) }`.
- `OrigenRenglonCompra` agrega `DEVOLUCION`; `ComprobanteCompraRenglon.devolucionProveedorRenglonId`. `ComprobanteCompra.devuelveMercaderia Boolean @default(false)`.
- Concepto contable `MERCADERIA_A_ACREDITAR` (por defecto cuenta `1.1.05.003`, si no existe en el plan, la primera de activo corriente de mercaderías; *decisión mía: la cuenta la elige el constructor según el plan existente y se documenta*).

### 2. Remito de devolución
- `POST /api/compras/devoluciones` (`compra.registrar` o el permiso que hoy registra comprobantes de compra) `{ terceroId (proveedor), depositoId, fecha, observaciones?, renglones: { articuloId, cantidad > 0 }[] ≥ 1 }`.
- Validaciones: proveedor activo; artículos con control de stock (`El artículo <código> no controla stock: acredítelo con la nota de crédito`); período abierto; el modo de stock (AVISAR/BLOQUEAR) se aplica como en las salidas.
- Salida con `motor.moverVarios` tipo `DEVOLUCION_COMPRA` al costo promedio; asiento `MERCADERIA_A_ACREDITAR` (D) / `MERCADERIAS` (H) por el importe de la salida; la regularización por stock negativo como en las demás salidas.
- `GET /api/compras/devoluciones` (filtros proveedor, pendientes), `GET :id`, `GET :id/pdf` (*Devolución al proveedor N°*), `POST :id/anular` `{ motivo }`: revierte stock y asiento; con renglones acreditados → 400 `La devolución tiene notas de crédito: anúlelas primero`.
- `GET /api/compras/devoluciones/pendientes-acreditar?terceroId=` → renglones con `pendiente = cantidad − cantidadAcreditada`, costo unitario de salida.

### 3. Nota de crédito desde devoluciones
- Renglón de NC de compra `origen: 'DEVOLUCION'` con `devolucionProveedorRenglonId`: solo en `NOTA_CREDITO` del mismo proveedor (`La devolución es de otro proveedor`); cantidad ≤ pendiente (`La cantidad a acreditar (<q>) supera lo pendiente de la devolución (<p>)`); su cuenta contable es `MERCADERIA_A_ACREDITAR`; al confirmar suma `cantidadAcreditada`; al anular la NC, resta.
- Stock al confirmar la NC: no hay movimiento de cantidad. La diferencia entre el importe acreditado en pesos y el costo de salida de esas unidades (`cantidad × costoUnitario`) va a `MERCADERIA_A_ACREDITAR` (para dejarla en cero) contra `repartir` (stock / costo de lo vendido), como las NC/ND de hoy.
- Una NC con renglones `DEVOLUCION` no admite `devuelveMercaderia` (`La mercadería ya salió con la devolución al proveedor`).

### 4. Casilla Devuelve mercadería
- `ComprobanteCompra.devuelveMercaderia` (solo NC; con depósito obligatorio: `Indique el depósito`). Al confirmar, los renglones con artículo con stock (origen DIRECTO) salen con `DEVOLUCION_COMPRA` al costo promedio; el asiento de stock: Mercaderías (H) por el costo de salida; la diferencia con el importe acreditado (que ya va a Mercaderías por la cuenta del renglón) se reparte con `repartir`. Al anular la NC se revierten.
- Sin la casilla, la NC de compra sigue como hoy (ajuste de costo sin movimiento de cantidad).

### 5. Pantallas
- Compras → *Devolución al proveedor*: proveedor, depósito, fecha, renglones (artículo, cantidad, stock disponible), *Confirmar*, PDF; consulta con estado *Pendiente de NC* / *Acreditada* / *Anulada*.
- Comprobante de compra (NC): botón *Agregar desde devoluciones* (lista de pendientes del proveedor) y casilla *Devuelve mercadería*.

## Restricciones
- Enum nuevo en su propia migración; modelos en `MODELOS_DE_EMPRESA`; desplegar en las tres bases.
- Mensajes exactos de §2–§4.

## Lo que queda al constructor
- Permiso exacto (el que hoy registra comprobantes de compra).
- Código de la cuenta de tránsito según el plan de cuentas de ejemplo.
- Cómo se reusa `repartir` y la regularización de `compras-stock.ts`.
