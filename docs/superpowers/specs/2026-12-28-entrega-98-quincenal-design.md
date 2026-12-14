# Entrega 98 — Liquidación quincenal (primera quincena como anticipo)

Pendiente 44, segunda parte. Diseño por decisión propia (autorización permanente del usuario).

## Por qué
Los jornalizados (y algunos mensualizados) cobran cada quincena. Hoy solo hay liquidación mensual.

## Enfoques
1. Dos liquidaciones completas por mes (1.ª y 2.ª quincena), cada una con aportes, F.931/LSD/SAC/Ganancias sumando ambas — toca todos los procesos que hoy toman "la mensual del mes". Descartado por riesgo y alcance.
2. **Primera quincena como anticipo (elegido):** una liquidación `QUINCENA` paga los días 1 a 15 (básico + antigüedad − aportes de ley estimados) a los empleados con pago quincenal; la mensual sigue liquidando el mes completo (aportes, contribuciones, F.931, LSD, SAC y Ganancias sin cambios) y descuenta como "Anticipo primera quincena" el neto ya cobrado. La segunda quincena es el neto de la mensual.

## Alcance
- `Empleado.pagoQuincenal` (Boolean, por defecto false). Web: casilla "Pago quincenal" en la ficha.
- `TipoLiquidacion` suma `QUINCENA`. Alta: `POST sueldos/liquidaciones {tipo: 'QUINCENA'}`; una por mes ('Ya existe la liquidación de la primera quincena de MM/AAAA'); no con la mensual del mes cerrada ('La liquidación mensual de MM/AAAA ya está cerrada').
- Empleados de la quincena: con pago quincenal, ingreso ≤ día 15, sin egreso antes del día 1 y sin final con egreso ≤ 15.
- Cálculo (`liquidarQuincena`): solo conceptos BASICO, ANTIGÜEDAD y DESCUENTO_LEY.
  - Mensualizado: básico mensual ÷ 30 × días de la quincena (días 1–15 dentro de ingreso/egreso, menos licencias sin goce en esos días).
  - Jornalizado: valor × días u horas cargados en la quincena.
  - Sin Ganancias, embargos ni contribuciones patronales. Días trabajados del recibo = días de la quincena.
- Novedades de la quincena: solo `DIAS_TRABAJADOS`/`HORAS_TRABAJADAS` de jornalizados ('En la primera quincena solo se cargan días u horas trabajados'); tope: días de la quincena / 24 h por día.
- Mensual y final de un empleado con pago quincenal:
  - Los días u horas de la quincena se suman a los cargados en la mensual (que son los de la segunda quincena); el tope del mes considera ambos.
  - Con la quincena cerrada, renglón de descuento código 690 "Anticipo primera quincena" por el neto de su recibo (sin concepto; después de Ganancias y embargos).
  - Con la quincena en borrador: aviso 'La primera quincena de MM/AAAA no está cerrada: no se descuenta el anticipo' y no se puede cerrar la mensual ni la final ('Cierre primero la primera quincena de MM/AAAA').
- Cierre de la quincena: numera recibos; no genera asiento ni retención de Ganancias. El pago (Pagar sueldos) debita Sueldos a pagar como siempre; el descuento 690 de la mensual acredita Sueldos a pagar en su asiento.
- Reapertura de la quincena: no si la mensual o una final del mes que la descontó está cerrada ('La primera quincena se descontó en la liquidación mensual de MM/AAAA: reábrala primero').
- LSD: el renglón 690 no se informa en el registro 03; la quincena no genera LSD propio ('La primera quincena se declara en la liquidación mensual'). F.931 sin cambios (toma la mensual).
- Licencias sin goce: también bloquean/recalculan la quincena del mes.
- Web: tipo "Primera quincena" al crear; período "1.ª quincena MM/AAAA"; panel de novedades de la quincena solo con días/horas.

## No objetivos
Segunda quincena como liquidación separada, LSD con tipo de liquidación quincenal, quincenas con presentismo u otros conceptos.

## Decisiones propias
- Los aportes de la quincena son informativos (estimación en el recibo); los que se declaran y contabilizan son los de la mensual.
- Si el anticipo supera el neto del mes, el recibo de la mensual queda con neto negativo y sin pago pendiente (mismo criterio que E22 §2.1).
