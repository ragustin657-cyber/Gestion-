# Entrega 95 — Licencias especiales (art. 158 LCT) y sin goce

Pendiente 43 (resto, parte 1). Autorización permanente del usuario: diseño por decisión propia, sin aprobación previa.

## Por qué
Hoy solo hay vacaciones y ausencias injustificadas. Falta registrar las licencias especiales pagas (art. 158) y las licencias sin goce, que suspenden el pago.

## Alcance
- Modelo `LicenciaEmpleado` (empresa, empleado, tipo, desde, hasta, días corridos, observaciones, creadoPor).
- Tipos y días legales (art. 158): NACIMIENTO 2, MATRIMONIO 10, FALLECIMIENTO (cónyuge/conviviente, hijos, padres) 3, FALLECIMIENTO_HERMANO 1, EXAMEN 2 por examen con tope 10 por año calendario, SIN_GOCE sin tope.
- Superar los días legales es **aviso**, no error (convenios mejores).
- Validación: fechas reales, hasta ≥ desde, dentro de la relación laboral, sin superponerse con otra licencia ni con vacaciones (y las vacaciones tampoco se superponen con licencias).
- Licencias con goce: solo registro (el mensual cobra igual).
- SIN_GOCE: sus días dentro del mes se restan de los días trabajados en la mensual y en la final (básico y antigüedad proporcionales); en el SAC se restan los días del semestre.
- Bloqueo: una licencia sin goce no se carga, modifica ni borra si toca un mes con liquidación (mensual, SAC del semestre o final del empleado) cerrada. Recalcula los borradores de los meses que toca.
- API: `GET sueldos/licencias?anio=`, `GET sueldos/empleados/:id/licencias`, `POST/PUT/DELETE sueldos/licencias[/:id]`. Permisos sueldos.ver / sueldos.liquidar.
- Web: página "Licencias" en el menú de Sueldos: año, tabla (legajo, empleado, tipo, desde, hasta, días, observaciones, Modificar/Eliminar) y formulario modal con avisos.

## No objetivos
Enfermedad inculpable (art. 208), maternidad, situación de revista en el LSD (pendiente 45), solicitudes con aprobación (E96).

## Enfoques
1. Licencias como novedades de la liquidación — atadas a un mes, no sirven para períodos que cruzan meses ni para registro. Descartado.
2. Modelo propio con fechas, que la liquidación consulta (elegido) — mismo patrón que vacaciones.
3. Unificar vacaciones y licencias en un modelo — cambio grande del saldo de vacaciones. Descartado.

## Decisiones propias
- Sin goce reduce días trabajados (no usa el concepto AUSENCIA): así funciona aunque la empresa no tenga concepto de ausencia. Los conceptos fijos se pagan completos.
- El tope de examen se cuenta por año calendario de `desde`.
