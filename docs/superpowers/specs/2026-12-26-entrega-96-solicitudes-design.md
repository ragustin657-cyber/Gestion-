# Entrega 96 — Solicitudes de vacaciones y licencias con aprobación

Pendiente 43 (último resto). Autorización permanente del usuario: diseño por decisión propia.

## Por qué
Hoy quien liquida carga directamente los períodos de vacaciones y las licencias. Falta el circuito en que un responsable (jefe de área o el mismo empleado con usuario) pide y quien liquida aprueba o rechaza.

## Alcance
- Permiso nuevo `sueldos.solicitar` ("Solicitar vacaciones y licencias"); la migración lo agrega a los roles Administrador existentes.
- Modelo `SolicitudAusencia`: empleado, clase (VACACIONES | LICENCIA), tipo de licencia (si es licencia), año de vacaciones (si son vacaciones), desde, hasta, días corridos, observaciones, estado (PENDIENTE | APROBADA | RECHAZADA | CANCELADA), solicitadoPor/En, resueltoPor/En, motivo de rechazo, y el período o la licencia creados al aprobar.
- Pedir (`POST sueldos/solicitudes`, permiso sueldos.solicitar): valida fechas reales, hasta ≥ desde, relación laboral, año de vacaciones válido, que no se superponga con vacaciones, licencias ni otra solicitud pendiente del empleado. Devuelve avisos (saldo de vacaciones insuficiente, días legales de la licencia).
- Listar: `GET sueldos/solicitudes?estado=` con sueldos.ver (todas); `GET sueldos/solicitudes/mias` con sueldos.solicitar (las propias).
- Aprobar (`POST sueldos/solicitudes/:id/aprobar`, sueldos.liquidar): solo pendientes; nadie aprueba la propia ("No puede aprobar una solicitud propia"); crea el período de vacaciones o la licencia con las mismas validaciones y efectos de la carga directa (bloqueos por liquidación cerrada, recálculo de borradores), en la misma transacción. Devuelve los avisos de esa carga.
- Rechazar (`POST .../rechazar` {motivo obligatorio}, sueldos.liquidar): solo pendientes; tampoco la propia.
- Cancelar (`POST .../cancelar`): quien la pidió, solo pendientes.
- Web: página "Solicitudes" en Sueldos (permiso sueldos.ver o sueldos.solicitar): formulario para pedir, lista con filtro por estado, botones Aprobar/Rechazar (con motivo)/Cancelar según permiso y autoría.

## No objetivos
Notificaciones por mail, vínculo usuario-empleado (el que pide elige el empleado), aprobación en varios niveles.

## Enfoques
1. Período/licencia con un estado "pendiente" — obliga a filtrar pendientes en saldos, liquidación y superposiciones. Descartado.
2. Modelo de solicitud aparte que al aprobarse crea el período o la licencia (elegido): la liquidación no cambia.

## Decisiones propias
- Las vacaciones aprobadas se cargan como pagadas por el sistema (no "liquidado afuera"); quien liquida lo cambia luego si hace falta.
- Una solicitud aprobada no se revierte desde acá: se modifica o elimina el período/licencia en su pantalla.
