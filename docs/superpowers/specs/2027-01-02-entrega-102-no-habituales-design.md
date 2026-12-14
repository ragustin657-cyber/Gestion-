# Entrega 102 — Ganancias: retribuciones no habituales separadas

## Por qué
Pendiente 46. RG 4003: las retribuciones no habituales (bonos, gratificaciones, premios no mensuales; el SAC tiene su
tratamiento propio y queda fuera) se imputan en forma proporcional al mes de pago y a los meses que restan del año fiscal
cuando superan el 20 % de la remuneración bruta habitual del mes de pago; si no lo superan, se imputan enteras en el mes. El
F.1359 las informa aparte (registro 03, campo 4 «Retribuciones no habituales», posiciones 29-43), hoy en 0.

## Qué
- Concepto de sueldo: marca `noHabitualGanancias` (sólo remunerativo o no remunerativo, no exento; un descuento no la lleva).
  Web: casilla «No habitual (Ganancias: se prorratea)».
- Acumulado: lo no habitual (de esta empresa) se separa de la bruta habitual, por mes de pago.
- Retención mensual del mes k: por cada mes de pago m ≤ k cuya no habitual NH supere el 20 % de la habitual de ese mes, se
  computa NH × (k − m + 1) / (13 − m); el resto queda diferido. Sin superar el 20 %, entera. La hoja avisa lo diferido.
- Final, anual e informativa: entera (la relación o la función de agente termina; ruling, costo: si la informativa debiera
  prorratear, adelanta impuesto).
- Aportes: enteros en el mes (no se prorratean).
- F.1359: registro 03 campo 4 = no habituales del año; «Remuneración bruta» sin ellas; total sin cambio. Certificado: el renglón
  «Remuneración bruta y no habituales» suma ambos. F.1359 guardados antes (sin el dato) siguen valiendo como 0.

## No
- Otros empleos no habituales (campo 7) siguen en 0: el F.572 no los separa.
