# Entrega 70 — Conciliación de cajas y conversión entre monedas (pendiente 28)

## Intención
Hoy la caja tiene arqueo (contado contra sistema, con asiento por la diferencia), pero nada impide cargar o anular movimientos de un período ya arqueado, no hay detalle de lo que pasó entre un arqueo y otro, y las cuentas y cajas en moneda extranjera no se valúan en pesos: el saldo contable queda a la cotización histórica de cada movimiento. Esta entrega cierra esos dos huecos.

El usuario pidió ir lo más rápido posible y autorizó a decidir el alcance (*Decisión mía* en todo el documento).

## Enfoques considerados
1. **Cierre de caja como un arqueo que cierra** (elegido): el arqueo existente gana la opción «cerrar la caja hasta esta fecha», igual que la conciliación bancaria bloquea su período. Reutiliza el asiento de diferencias y la numeración.
2. Una entidad «conciliación de caja» con períodos, como la bancaria: duplica el arqueo y no hay extracto contra el cual vincular.
3. Solo un informe de movimientos entre arqueos: no evita que se modifique un período ya contado.

Para monedas:
1. **Diferencia de cambio de tesorería por fecha** (elegido): valúa cada cuenta contable de bancos y cajas en moneda extranjera con la cotización del día y genera un asiento de ajuste contra diferencia de cambio positiva o negativa.
2. Mostrar el saldo en pesos en la conciliación bancaria: informa pero no corrige la contabilidad.

## Diseño

### Cierre de caja
- `Arqueo` gana `cierra Boolean @default(false)`, `denominaciones Json?` (lista `{valor, cantidad}`), `reabiertoEn DateTime?`, `motivoReapertura String?`.
- El saldo del sistema del arqueo pasa a ser el saldo **a la fecha del arqueo** (antes era el saldo total, que incluía movimientos de fechas posteriores).
- Si vienen denominaciones, el contado debe ser igual a Σ valor × cantidad (400 «El contado no coincide con el detalle de billetes y monedas»).
- Con `cierra: true`: la fecha no puede ser anterior o igual a la del último cierre vigente de la caja (400 «La caja ya está cerrada hasta dd/mm/aaaa»). El arqueo se registra (con su movimiento de diferencia) y la caja queda cerrada hasta esa fecha.
- Bloqueo: `registrarMovimiento` con caja y `anularMovimientos` sobre movimientos de caja rechazan fechas iguales o anteriores al último cierre vigente: 400 «La caja está cerrada hasta dd/mm/aaaa». La caja se bloquea (`bloquear('Caja')`) antes de verificar.
- Reapertura: `POST /tesoreria/arqueos/:id/reabrir {motivo}`; solo el último cierre vigente de la caja; pone `cierra=false`, guarda motivo y fecha, audita. El movimiento de diferencia queda (fue real).
- Detalle: `GET /tesoreria/arqueos/:id` devuelve el arqueo con caja, período (desde el día siguiente al cierre vigente anterior, o el primer movimiento), saldo inicial, ingresos, egresos, saldo final del sistema, contado, diferencia, denominaciones y los movimientos del período (excluido el de diferencia del propio arqueo).
- Listado: agrega `cierra`, `reabiertoEn`.

### Diferencia de cambio de tesorería
- Modelo `AjusteCambioTesoreria {id, empresaId, numero, fecha, detalle Json, asientoId, anuladoEn?, creadoPor, creadoEn}`; numeración `ACT`.
- `GET /tesoreria/diferencia-cambio?fecha=` (vista previa) agrupa cuentas bancarias y cajas **activas o con saldo** cuya moneda no es ARS por cuenta contable. Por grupo: cuenta contable, moneda, saldo en moneda a la fecha, cotización del día (o la última anterior), valor en pesos, saldo contable a la fecha (ejercicio que contiene la fecha, debe − haber hasta la fecha) y ajuste = valor − saldo contable. Si la cuenta contable la usa también una cuenta o caja de otra moneda, el grupo sale con `aviso` «La cuenta contable la usan cuentas de distinta moneda» y sin ajuste. Sin cotización: 400 de `cotizacion`.
- `POST /tesoreria/diferencia-cambio {fecha}` genera un asiento con un par de renglones por ajuste no nulo: ajuste positivo → debe cuenta, haber DIFERENCIA_CAMBIO_POSITIVA; negativo → debe DIFERENCIA_CAMBIO_NEGATIVA, haber cuenta. Sin ajustes: 400 «No hay diferencias de cambio para registrar». Guarda el detalle y audita.
- `GET /tesoreria/diferencia-cambio/ajustes` lista; `POST /tesoreria/diferencia-cambio/ajustes/:id/anular` genera el contraasiento a la misma fecha y marca `anuladoEn`.
- Permisos: ver con `tesoreria.ver`, generar y anular con `tesoreria.operar`.

### Web
- Arqueo: casilla «Cerrar la caja hasta esta fecha», detalle opcional de billetes y monedas (valor, cantidad; completa el contado), columnas «Cierre» (Sí / Reabierto) y acciones «Ver» (modal con el detalle) y «Reabrir» (pide motivo).
- Página nueva «Diferencia de cambio» en tesorería: fecha, tabla de la vista previa, botón «Generar asiento», listado de ajustes con «Anular».

## No incluido
- PDF del cierre de caja; cierre automático diario; diferencia de cambio de cuentas corrientes de clientes y proveedores (ya se ajustan al aplicar).

## Lo que queda al constructor
Nombres internos, la forma exacta de las respuestas y la ubicación del menú.
