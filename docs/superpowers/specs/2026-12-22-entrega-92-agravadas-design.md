# Entrega 92 — Liquidación final: indemnizaciones agravadas y multas (pendiente 42, segunda parte)

## Intención
Al dar de baja a un empleado se puede deber más que la indemnización común: el despido por maternidad o matrimonio, el discriminatorio, o importes que surgen de un acuerdo o de una sentencia. Hoy no hay forma de cargarlos en la final.

## Comportamiento
En el egreso hay una lista de **agravantes**. Cada uno genera un renglón no remunerativo indemnizatorio (fuera de aportes y del F.931, cargado a la cuenta de indemnizaciones):
- **MATERNIDAD_MATRIMONIO (arts. 178/182):** renglón 360 "Indemnización agravada (art. 182)" = 13 × mejor remuneración (un año más el SAC), sin tope. Solo con despido sin causa.
- **DISCRIMINATORIO (art. 245 bis):** renglón 361 "Agravamiento por despido discriminatorio (art. 245 bis)" = porcentaje (del 50 al 100) de la indemnización del renglón 300. Solo con despido sin causa y no se acumula con el anterior.
- **OTRO:** renglón 362 con la descripción y el importe que cargue el usuario (multas, acuerdos, sentencias). Se admite con cualquier causa y puede haber varios.

## Validaciones
- "Las indemnizaciones agravadas corresponden al despido sin causa".
- "El agravamiento por despido discriminatorio va del 50 % al 100 %".
- "El despido discriminatorio no se acumula con otras indemnizaciones agravadas".
- "Indique la descripción y el importe".
- "Cada agravante se carga una sola vez" (salvo OTRO).

## Ganancias
El 360 y el 361 son exentos (rubro Indemnizaciones), igual que el 300. Los otros importes (362) son gravados: pueden ser diferencias salariales o acuerdos (revisión E92). Si alguno es exento, se carga con un concepto exento.

## Libro de Sueldos
Códigos ARCA 520014 para el 360 y el 361, y 550000 para el 362.

## Fuera de alcance
- Las multas de la Ley 24.013 y los arts. 1 y 2 de la Ley 25.323, derogados por la Ley 27.742. Si un juzgado las aplica igual, se cargan como OTRO.
- El certificado del art. 80 (entrega 93).
