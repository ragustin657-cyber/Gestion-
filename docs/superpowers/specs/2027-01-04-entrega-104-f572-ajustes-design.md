# Entrega 104 — F.572 sección 6 (Ajustes): retroactivos de otros empleadores y reintegro de SGR

## Por qué
Pendiente 46. El SiRADIG tiene una sección de ajustes: (a) montos retroactivos de períodos anteriores pagados por otro
empleador y cobrados en el año, (b) reintegro de aportes a sociedades de garantía recíproca (SGR) deducidos antes. El F.1359
informa (a) en el registro 03 campo 12 «Otros empleos - Ajustes de períodos anteriores sobre remuneraciones gravadas»
(149-163) y en el 04 campo 18 «Otros empleos → Ajustes de períodos anteriores sobre remuneraciones exentas o no alcanzadas»
(239-253). No tiene campo para (b).

## Qué
- F.572: `ajustes?: { retroactivos: { cuit, nombre, mes, gravado, exento, aportes }[]; sgr: { mes, importe }[] }`; carga
  manual (la importación no lo trae y lo conserva al reimportar, como los beneficios de la E103).
- Cálculo (todos los modos, meses ≤ mes del cálculo): retroactivo gravado suma a la ganancia bruta; sus aportes, a los
  aportes; el exento no suma. El reintegro de SGR resta de la deducción SGR informada; si la supera, el excedente suma a la
  ganancia bruta. La informativa los toma igual.
- F.1359: 03 campo 12 = retroactivos gravados; 04 campo 18 = retroactivos exentos (y en el total exento); 05 campo 4 «Otros
  empleos - aportes» suma los aportes de los retroactivos; 05 SGR = deducción neta del reintegro; el excedente del reintegro
  va en 03 campo 11 «Ajustes de períodos anteriores sobre remuneraciones gravadas» (Ruling: el F.1359 no tiene campo para
  el reintegro; costo si es otro: re-armar el archivo con la ubicación correcta).
- Web (editor del F.572): tabla «Ajustes: retroactivos de otros empleadores» (CUIT, nombre, mes, gravado, exento, aportes) y
  «Ajustes: reintegro de aportes a SGR» (mes, importe); el resumen cuenta los ajustes.

## No
- Retroactivos de esta empresa (campo 11 propio): no aplica, los paga el sistema en el mes.
