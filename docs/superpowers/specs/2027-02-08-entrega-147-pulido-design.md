# Entrega 147 — pulido (diseño corto)

**Intención:** cerrar el pendiente §3.4 «El control de sobregiro compara contra el total de hoy, no contra el saldo a la fecha del movimiento».

- Un egreso de caja con fecha anterior al ingreso que lo cubre la dejaba en negativo ese día, y un egreso intermedio podía dejar negativo un día posterior, porque el control comparaba contra el saldo total de hoy.
- Nuevo `disponibleCaja(tx, cajaId, fecha)` en `tesoreria-comun.ts`: el menor de los saldos acumulados desde `fecha` en adelante (saldo a esa fecha y luego día por día). Lo usan todos los controles de sobregiro de caja: movimiento de caja, rendición de fondo fijo, transferencia interna, depósito, traslado, pago de orden de pago, pago de sueldos y la anulación de un ingreso (su efectivo tiene que seguir disponible desde la fecha del ingreso).
- Mensajes de siempre: «Saldo insuficiente en la caja» y «Hay valores de este ingreso que ya se movieron».

**Enfoques:** mínimo de saldos acumulados desde la fecha (elegido; una consulta agrupada por día) contra comparar solo con el saldo a la fecha (deja pasar el caso del egreso intermedio) o prohibir movimientos con fecha anterior al último (cambia el uso habitual de cargar atrasado).
