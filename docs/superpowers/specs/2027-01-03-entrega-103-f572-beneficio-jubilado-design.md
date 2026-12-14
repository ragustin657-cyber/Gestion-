# Entrega 103 — F.572 sección 5 (Beneficios): deducción específica de jubilados, pensionados y retirados

## Por qué
Pendiente 46. SiRADIG (www.afip.gob.ar/572web/carga-datos/beneficios.asp): para jubilados, pensionados o retirados la
ganancia no imponible y la deducción especial (art. 30 inc. a y c) se reemplazan por una deducción específica de 8 veces la
suma de los haberes mínimos garantizados, si es mayor. Condiciones (declaradas por el empleado en la sección 5): no percibir
otros ingresos superiores a la GNI y no estar obligado a Bienes Personales (salvo vivienda única). F.1359: registro 02
«Beneficio» (Tabla 2: 1 sin beneficio, 2 J/P/R) y registro 06 campo 14 «Deducción específica» (posiciones 127-141); Tabla 5/6
del manual traen el monto acumulado y anual.

## Qué
- Tabla de Ganancias por semestre: nuevo importe `deduccionEspecifica` (anual, como los demás; opcional, 0 por defecto). Web:
  «Deducción específica (jubilados)».
- F.572: `beneficios: { jubilado: boolean }` (carga manual; la importación del XML no lo trae). Web: casilla «Jubilado,
  pensionado o retirado: deducción específica (sección 5)».
- Cálculo (mensual, final, anual, informativa): si el F.572 tiene el beneficio y la específica (acumulada o anual, según el
  modo, igual que la GNI) es mayor que GNI + especial, se computa la específica y GNI y especial van en 0. Si no es mayor, se
  computan GNI y especial como siempre (prevalece la mayor). Con la tabla sin específica (0) no cambia nada y la hoja avisa
  «Beneficio de jubilado sin deducción específica en la tabla».
- Hoja: renglón «Deducción específica» (web y PDF) cuando es > 0.
- F.1359: 02 Beneficio = 2 cuando se aplicó la específica; 06 campo 14 = específica; total art. 30 la suma; el tope del art. 30
  por remuneraciones la limita en el orden especial, GNI, específica, cónyuge, hijos, incapacitados. Datos viejos: 1 y 0.

## No
- No se verifican las condiciones (las declara el empleado). Zona patagónica y demás regímenes: otra entrega.
