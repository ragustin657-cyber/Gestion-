# Entrega 112 — Cobranzas: cobradores por cliente y bloqueo de ventas por deuda o límite de crédito

Pendiente 48. Autorización vigente: encadenar entregas sin pedir aprobación.

## Intención
Repartir la cartera entre cobradores y no seguir vendiendo a crédito a quien ya debe demasiado o hace mucho.

## Cobradores
- Maestro `Cobrador { nombre, activo }` (único por empresa), ABM en ventas (permiso `venta.maestros`).
- `Tercero.cobradorId` (cliente). La agenda de cobranzas filtra por cobrador (`?cobradorId=`, `?cobradorId=ninguno` = sin cobrador) y muestra el cobrador de cada cliente.

## Control de crédito
- Por cliente: `limiteCredito` (pesos, vacío = sin límite) y `diasMoraBloqueo` (vacío = sin control).
- Se controla al emitir facturas y notas de débito (no en NC ni en reintentos con número reservado):
  - Límite: deuda en cuenta corriente (saldo en pesos de sus movimientos, neto de lo a favor) + total en pesos del comprobante > límite →
    400 `Supera el límite de crédito de <cliente>: deuda $X + este comprobante $Y = $Z (límite $L)`.
  - Mora: un movimiento con saldo vencido hace más de `diasMoraBloqueo` días →
    400 `<cliente> tiene deuda vencida hace N días (máximo M)`.
- Excepción: con `excederCredito: true` (al crear con `emitir` o en `POST :id/emitir`) y el permiso nuevo `venta.excederCredito`
  se emite igual y queda en la auditoría; sin el permiso: 400 `No tiene permiso para exceder el crédito del cliente`.
- Pedidos y remitos no se controlan (fuera de alcance).

## Web
- Ficha del tercero: Cobrador, Límite de crédito, Días de mora para bloquear.
- Maestro de cobradores (menú Ventas).
- Agenda: selector de cobrador.
- Factura/ND: con el permiso, casilla "Exceder el crédito del cliente" junto a Emitir.

## Approaches
1. Control en la reserva de la emisión (elegido): un solo punto, con el total definitivo y dentro de la transacción.
2. Control al guardar el borrador — descartado: el borrador no es venta y el total puede cambiar.
3. Modo global avisar/bloquear — descartado: el límite vacío ya es "sin control" y el permiso cubre la excepción.
