# Entrega 94: feriados, vacaciones en días hábiles y adicionales por convenio

## Intención
Primera parte del pendiente 43. Algunos convenios dan las vacaciones en días hábiles y otros suman días a la escala de la ley (art. 150 LCT). Para contar días hábiles hace falta un calendario de feriados de la empresa.

## Qué se construye
- **Feriados** (modelo `Feriado`: empresa, fecha única por empresa, descripción ≤ 100).
  - `GET /api/sueldos/feriados?anio=` (sueldos.ver), ordenados por fecha.
  - `POST /api/sueldos/feriados` {fecha, descripcion} (sueldos.liquidar). Errores: 'Indique la descripción', 'Ya hay un feriado cargado el DD/MM/AAAA'.
  - `DELETE /api/sueldos/feriados/:id` (sueldos.liquidar); 404 'Feriado inexistente'.
- **Convenio**: `vacacionesHabiles` (bool, default false) y `diasVacacionesAdicionales` (entero 0 a 30, default 0), editables con el PUT del convenio (opcionales en el esquema; si no vienen se conservan).
- **Días que corresponden**: la escala de la ley (14/21/28/35) más los adicionales del convenio del empleado. Con menos de 183 días trabajados en el año (1 cada 20) no se suman adicionales. Vale para el saldo y para la liquidación final.
- **Período de vacaciones**: nuevo `diasSaldo` (días que descuenta del saldo).
  - Convenio en días corridos: `diasSaldo = dias`.
  - Convenio en días hábiles: lunes a viernes que no sean feriado, entre desde y hasta inclusive. Si da 0: error 'El período no tiene días hábiles'.
  - `dias` (corridos) sigue siendo lo que se paga en el recibo (art. 155: sueldo / 25 por día de vacaciones).
  - Los tomados del saldo, el aviso de saldo superado y la final usan `diasSaldo`. En la final, un período que empieza en el mes del egreso y se recorta al egreso cuenta sus días hábiles hasta el egreso.
  - Migración: `diasSaldo` = `dias` para los períodos existentes.
  - Cambiar feriados o el convenio no recalcula los períodos ya cargados (se recalcula al editarlos).
- **Web**:
  - Vacaciones: sección "Feriados" con el año, la lista (fecha y descripción, botón Quitar) y alta (fecha + descripción + Agregar).
  - En el detalle del empleado, la columna Días muestra "N (M hábiles)" cuando difieren.
  - Convenios: "Vacaciones en días hábiles" (checkbox) y "Días adicionales de vacaciones" (número) con botón "Guardar vacaciones".

## Fuera de alcance
Licencias especiales (E95), solicitudes con aprobación (E96), carga automática de feriados nacionales. Las vacaciones fraccionadas ya se registran como varios períodos del mismo año.

## Decisiones (mías)
- En convenios de días hábiles, las vacaciones no gozadas de la final se pagan por día pendiente con el mismo divisor 25.
