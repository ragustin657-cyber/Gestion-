# Entrega 76 — Distribución automática de resultados (diseño)

Pendiente 34. Hoy la asamblea que trata el resultado del ejercicio se registra con un asiento manual. Las decisiones son mías, según el ritmo acordado, y van marcadas *(Decisión mía)*.

## Objetivo

Registrar la distribución que aprueba la asamblea con un asistente. El sistema:

- calcula el resultado a distribuir;
- sugiere la reserva legal según la ley 19.550;
- genera el asiento con los destinos;
- permite anular la distribución.

## No incluye

- Retenciones sobre dividendos (impuesto cedular): hoy no hay retención a personas humanas en la distribución.
- El pago de los dividendos, que se hace con una orden de pago o un movimiento de tesorería existente.
- Las acciones liberadas en el registro de accionistas.

## Cuentas

- **Nuevas cuentas en el plan modelo** *(Decisión mía)*. También se agregan a las empresas existentes que tengan los rubros madre, con una migración que sigue el patrón de E57/E58:
  - 3.3 Reservas (rubro)
  - 3.3.01 Reserva legal
  - 3.3.02 Reservas facultativas
  - 2.1.04 Otras deudas (rubro)
  - 2.1.04.001 Dividendos a pagar
  - 2.1.04.002 Honorarios de directores a pagar
- **Conceptos nuevos:** RESERVA_LEGAL, RESERVAS_FACULTATIVAS, DIVIDENDOS_A_PAGAR y HONORARIOS_DIRECTORES. Se cargan en ConfigCuenta y se precargan en la migración.
- **Conceptos que se reusan:** RESULTADO_DEL_EJERCICIO (3.2.02) y RESULTADOS_NO_ASIGNADOS (3.2.01).

## Modelo `DistribucionResultados`

- **Campos:**
  - id, empresaId, numero
  - ejercicioId: el ejercicio cuyo resultado se distribuye, que debe estar CERRADO.
  - fecha: fecha de la asamblea, dentro de un ejercicio abierto.
  - acta: texto opcional.
  - resultado
  - detalle Json: `[{destino, importe, cuentaContableId}]`
  - asientoId, anuladoEn?, motivoAnulacion?, creadoPor, creadoEn.
- **Unicidad:** una distribución vigente por ejercicio. Si ya hay una: 400 "El resultado del ejercicio N ya fue distribuido".

## Previa: `GET /contabilidad/distribucion-resultados/previa?ejercicioId&fecha`

1. **Ejercicio:** debe estar cerrado ("Cierre el ejercicio antes de distribuir su resultado").
2. **Resultado a distribuir:** el saldo acreedor de la cuenta RESULTADO_DEL_EJERCICIO al día anterior a `fecha`, en el ejercicio que contiene `fecha`. Normalmente viene de la apertura.
   - Si es ≤ 0, la previa avisa "No hay resultado positivo para distribuir". Con pérdida se permite solo la absorción: el saldo pasa entero a RESULTADOS_NO_ASIGNADOS *(Decisión mía)*.
3. **Pérdidas acumuladas:** el saldo deudor de RESULTADOS_NO_ASIGNADOS. La previa propone absorberlas primero (destino ABSORCION_PERDIDAS).
4. **Reserva legal sugerida** (art. 70 de la ley 19.550):
   - Base: 5 % de (resultado − pérdidas absorbidas).
   - Tope: lo que falte para que la reserva llegue al 20 % de (capital + ajuste de capital), es decir 20 % × (capital + ajuste) − reserva legal actual.
   - Si la base es ≤ 0, la reserva es 0.
   - Para capital y ajuste se usan las cuentas de los conceptos de ajuste: la cuenta 3.1 y sus descendientes.
5. **Respuesta:** `{ ejercicio, resultado, perdidasAcumuladas, absorcionSugerida, reservaLegalSugerida, capital, reservaLegalActual, cuentas: {destino: cuentaId} }`.

## Registrar: `POST /contabilidad/distribucion-resultados {ejercicioId, fecha, acta?, destinos}`

- **Destinos:** `[{destino, importe, cuentaContableId?}]`, con `destino` uno de:
  - RESERVA_LEGAL
  - RESERVA_FACULTATIVA
  - DIVIDENDO_EFECTIVO
  - DIVIDENDO_ACCIONES (crédito a la cuenta de capital: concepto capital = 3.1.01, o la que se indique)
  - HONORARIOS_DIRECTORES
  - ABSORCION_PERDIDAS
- **Validaciones:**
  - Importes > 0.
  - La suma no puede superar el resultado: "Los destinos superan el resultado a distribuir".
  - La reserva legal no puede ser menor que la sugerida, salvo con `confirmarReservaMenor: true` *(Decisión mía: aviso fuerte, no bloqueo, porque la asamblea puede resolver distinto y el contador responde)*. Sin la confirmación: 400 "La reserva legal es menor que la mínima de ley (X)".
- **Asiento** (origen DISTRIBUCION_RESULTADOS, a la fecha de la asamblea):
  - Debe: RESULTADO_DEL_EJERCICIO por el total del resultado.
  - Haber: cada destino a su cuenta (ABSORCION_PERDIDAS va a RESULTADOS_NO_ASIGNADOS).
  - Haber: el remanente no distribuido a RESULTADOS_NO_ASIGNADOS.
  - Si el resultado es pérdida, la cuenta 3.2.02 es deudora: el asiento acredita 3.2.02 y debita RESULTADOS_NO_ASIGNADOS.
- **Período:** el período de la fecha debe estar abierto. Se usa la validación existente de `asientos.generar`.

## Anular: `POST /contabilidad/distribucion-resultados/:id/anular {motivo}`

- Contraasiento a la fecha de hoy, o a la de la asamblea si es posterior.
- Marca la distribución como anulada.
- Si ya está anulada: 400.

## Listar

`GET /contabilidad/distribucion-resultados`.

## Permisos

- Ver: `plancuentas.ver`.
- Registrar y anular: `contabilidad.cerrar`.
- Auditoría: CREAR y ANULAR.

## Web

Página "Distribución de resultados" en `/contabilidad/distribucion-resultados`, con:

- Selector de ejercicio cerrado y fecha de asamblea.
- La previa: resultado, pérdidas, capital, reserva legal actual y sugerida.
- Tabla editable de destinos: la reserva legal se precarga con la sugerida y la absorción con la sugerida; se pueden agregar destinos. Muestra el remanente a resultados no asignados.
- Checkbox "Confirmo una reserva legal menor que la de ley", que aparece solo si hace falta.
- Botón Registrar.
- Historial con anular.
- Entrada de menú en Contabilidad.

## Pruebas

- **API, escenario base:**
  - Capital de 1.000.000.
  - Ganancia de 300.000 en el ejercicio 1.
  - Se cierra el ejercicio y se pide la previa en el ejercicio 2.
- **Casos API:**
  - Previa: resultado 300.000, reserva legal sugerida 15.000.
  - Tope de la reserva legal: con una reserva existente de 195.000, el tope (200.000) deja 5.000.
  - Pérdidas acumuladas: con 3.2.01 deudora por 50.000, se sugiere absorber 50.000 y la reserva queda en 5 % de 250.000 = 12.500.
  - Registrar con reserva legal, dividendo en efectivo y honorarios: verifica el asiento y que el remanente vaya a 3.2.01.
  - Errores:
    - suma excedida;
    - reserva menor que la de ley sin la confirmación;
    - ejercicio no cerrado;
    - doble distribución del mismo ejercicio.
  - Anular revierte el asiento y permite distribuir de nuevo.
  - Ejercicio con pérdida: el asiento la pasa a 3.2.01.
- **Web:** la previa precarga la reserva legal, se ve el remanente y el POST lleva los destinos.
- **E2E:** abrir la página y ver la previa.

## Precisiones al implementar *(Decisión mía)*

- **Fecha de la asamblea:** debe caer en el ejercicio siguiente al distribuido ("La asamblea debe ser en el ejercicio siguiente al distribuido"). Así el saldo de 3.2.02 es solo el resultado de ese ejercicio.
- **Resultado a distribuir:** saldo de 3.2.02 en ese ejercicio hasta la fecha de la asamblea inclusive (la apertura cae el primer día y debe contarse).
- **Capital:** concepto nuevo CAPITAL_SOCIAL (3.1.01). El capital para el tope es el saldo del rubro madre de esa cuenta (3.1: capital + ajuste). DIVIDENDO_ACCIONES acredita CAPITAL_SOCIAL salvo otra cuenta indicada.
- **Absorción:** no puede superar las pérdidas acumuladas ("La absorción supera las pérdidas acumuladas").
- **Cuenta indicada en un destino:** imputable, activa y de patrimonio neto o pasivo.
- **Pérdida:** sin destinos; el asiento pasa el saldo entero a RESULTADOS_NO_ASIGNADOS. Resultado cero: 400 "No hay resultado para distribuir".
- **Reabrir:** el ejercicio distribuido no se puede reabrir con una distribución vigente ("El resultado del ejercicio está distribuido: anule la distribución antes de reabrir").
- Importes redondeados a 2 decimales.
