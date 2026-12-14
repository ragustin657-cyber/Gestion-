# Entrega 93: certificado de trabajo (art. 80 LCT)

## Intención
Cierra el pendiente 42. Al extinguirse la relación, el empleador debe entregar el certificado de trabajo con el tiempo de servicios, la naturaleza de las tareas, los sueldos percibidos y los aportes y contribuciones a los organismos de la seguridad social (art. 80 LCT). Hoy el sistema tiene toda la información (egreso, recibos cerrados, contribuciones guardadas al cerrar) pero no emite el documento.

## Qué se construye
- `GET /api/sueldos/liquidaciones/:id/certificado-trabajo.pdf` (permiso `sueldos.ver`).
  - 404 'Liquidación inexistente' si no existe; 400 'El certificado de trabajo se emite desde una liquidación final' si no es FINAL; 400 'Cierre la liquidación final antes de emitir el certificado de trabajo' si está en borrador.
- PDF A4, una hoja (o más si los períodos no entran):
  - Título "CERTIFICADO DE TRABAJO" y subtítulo "Art. 80 de la Ley de Contrato de Trabajo".
  - Empleador: razón social, CUIT, domicilio.
  - Trabajador: apellido y nombre, CUIL, legajo, domicilio.
  - Relación: fecha de ingreso, fecha de egreso, causa del egreso, tiempo de servicios ("N años, M meses y D días"), convenio y categoría (tareas).
  - Tabla de remuneraciones y aportes: un renglón por recibo de las liquidaciones cerradas del empleado (mensual, SAC y final), en orden cronológico, con Período, Remunerativo, No remunerativo, Aportes y Contribuciones, y una fila de totales.
    - No remunerativo: sin los conceptos indemnizatorios de la final (300 a 399 sin concepto) ni las asignaciones familiares (no son sueldo).
    - Aportes: renglones de descuento cuyo concepto tiene destino seguridad social u obra social (el sindicato no es un organismo de la seguridad social).
    - Contribuciones: las guardadas al cerrar con destino seguridad social u obra social (ART y seguro de vida quedan fuera).
  - Leyenda: "Se extiende el presente en cumplimiento del art. 80 de la Ley de Contrato de Trabajo." Lugar y fecha, firma y aclaración del empleador.
- Tiempo de servicios: función pura `tiempoServicios(ingreso, egreso)` con fechas inclusive (ingreso 01/03/2021, egreso 15/11/2026 → 5 años, 8 meses y 15 días).
- Web: en la tarjeta del egreso de una liquidación final cerrada, botón "Certificado de trabajo" que descarga `certificado-trabajo-legajo-N.pdf`.

## Fuera de alcance
- El formulario PS.6.2 de ANSES (certificación de servicios) con su diseño oficial.
- Calificación profesional y cursos de capacitación (no se registran en el sistema).

## Decisiones (mías)
- Se exige la final cerrada: los aportes y contribuciones guardados son los del cierre.
- La categoría actual del empleado es la que figura como tareas.
