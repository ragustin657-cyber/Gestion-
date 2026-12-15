# Entrega 115 — Tarjetas: contracargos y cuotas con tasa a cargo del comercio

Pendiente 50 (partes 3 y 4). La tarjeta corporativa queda para la 116.

## Contracargos
La procesadora desconoce un cupón (el titular lo reclamó) y lo debita o no lo paga. El cliente vuelve a deberlo.

- `POST /api/tesoreria/cupones/:id/contracargo` `{ fecha, motivo }` con permiso `tesoreria.tarjetas`. Siempre por el importe total del cupón.
- El cupón debe estar PENDIENTE o LIQUIDADO y su ingreso debe tener cliente. Si no, el error es `El cupón no es de un cliente: registre el ajuste a mano`. Un cupón con contracargo pasa a estado CONTRACARGO.
- La fecha no puede ser anterior al cupón ni a su liquidación.
- **Cupón pendiente** (la procesadora no lo va a pagar): asiento Deudores por ventas en el debe, cuenta a cobrar de la tarjeta (la del cupón) en el haber. No hay movimiento bancario.
- **Cupón liquidado** (la procesadora lo debita): egreso en la cuenta bancaria de su liquidación (origen CONTRACARGO_TARJETA). Asiento Deudores por ventas en el debe, cuenta contable del banco en el haber.
- Cuenta corriente del cliente: movimiento CONTRACARGO_TARJETA_CLIENTE con fecha y vencimiento = fecha del contracargo y saldo = importe. Se suma a `ORIGENES_CLIENTE`, así entra en la deuda, la agenda, el límite de crédito y las aplicaciones de cobro. En las aplicaciones se muestra como `Contracargo <tarjeta> cupón N`.
- Modelo `ContracargoTarjeta` (cuponId único, fecha, motivo, importe, cuentaBancariaId?, asientoId, creadoPor).
- Una liquidación con algún cupón con contracargo no se puede anular: `Tiene cupones con contracargo`.
- Web: botón "Contracargo" en la consulta de cupones (pendientes y liquidados), con fecha y motivo.

## Cuotas con tasa a cargo del comercio
En los planes de cuotas sin interés para el cliente (p. ej. 3, 6 o 12 cuotas), la procesadora descuenta al comercio un costo financiero según la cantidad de cuotas.

- `Tarjeta.planesCuotas` es JSON con la forma `[{cuotas 2..60, tasa % sobre el bruto}]`, con cuotas sin repetir y la tasa >0 y ≤100 con 2 decimales. `Tarjeta.alicuotaIvaCostoFinanciero` vale por defecto 10.5 y solo admite 0, 10.5 o 21.
- `GET /api/tesoreria/liquidaciones-tarjeta/propuesta?cuponIds=a,b` devuelve `{ costoFinanciero, ivaCostoFinanciero }`. El costo es la suma de importe × tasa del plan de sus cuotas (los cupones de 1 cuota o sin plan no suman). El IVA es costo × alícuota. Todo se redondea a 2 decimales.
- Web:
  - El formulario de la tarjeta tiene un editor de planes y la alícuota.
  - La liquidación manual propone el costo financiero y su IVA al elegir cupones; el usuario los puede cambiar.
- Importación (E114): si el archivo no trae columna de costo financiero, no se cambia nada. Si la trae y el costo difiere del esperado en más de $1, el grupo muestra el aviso `Costo financiero distinto del plan (esperado $X)`. El aviso no bloquea la liquidación.
