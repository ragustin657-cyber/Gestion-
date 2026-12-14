# Entrega 90 — Reducciones de contribuciones por regímenes promocionales (pendiente 41)

## Intención
Hoy el código de modalidad de contratación se informa en el F.931, pero las contribuciones se calculan siempre completas. Si una empresa tiene un empleado en un régimen de promoción del empleo (Ley 26.940, nuevas contrataciones u otros), la deuda, el VEP y el asiento le salen más altos que lo que de verdad paga.

## Alcance
- Cada empleado puede tener **reducciones de contribuciones**: régimen (texto libre, p. ej. "Ley 26.940 art. 24"), porcentaje de reducción (más de 0 y hasta 100), mes desde y mes hasta (opcional).
- **No se cargan porcentajes por ley:** los regímenes cambian seguido y los porcentajes los carga el usuario.
- **Validaciones:**
  - "El porcentaje va de 0 a 100".
  - "El mes hasta no puede ser anterior al desde".
  - "El empleado ya tiene una reducción en ese período" (no se pueden superponer).
- **Cálculo:** al cerrar (y en la consulta de contribuciones), las contribuciones con destino **seguridad social** de un recibo cuyo período está dentro de la vigencia se reducen en ese porcentaje. La alícuota grabada pasa a ser la efectiva. Obra social, ART y seguro de vida no se reducen. Para el SAC se toma el mes de la liquidación.
- **F.931 y Libro de Sueldos:** "Marca de corresponde reducción" = 1 si el empleado tiene una reducción vigente en el mes.
- **Liquidaciones ya cerradas:** guardan sus contribuciones; cargar o borrar una reducción solo cambia lo que se cierre después (o al reabrir y volver a cerrar).
- **Web:** en la ficha del empleado, "Reducciones de contribuciones" con una tabla (régimen, porcentaje, desde, hasta, eliminar) y el formulario "Nueva reducción".

## Fuera de alcance
- Topes de remuneración por régimen.
- Requisitos de elegibilidad (tamaño de empresa, incremento de nómina).
- La conversión de la reducción a un código de ARCA.
