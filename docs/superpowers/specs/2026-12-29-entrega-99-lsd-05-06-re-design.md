# Entrega 99 — Libro de Sueldos Digital: registros 05 y 06 y envío rectificativo RE

**Pendiente 45.** Fuente: ARCA, "Libro de Sueldos Digital — Conceptos básicos y guía de uso", Anexo III (registros 05 y 06),
y "Guía para presentación de declaraciones juradas rectificativas" v2.0 (caso 2.B, importación con envío `RE`).

## Objetivo
Completar el archivo de importación del Libro con los registros opcionales que faltan y generar el archivo de la
rectificativa "sin impacto en las liquidaciones" (solo datos del F.931).

## Diseño de ARCA (copiado de la guía)
- **Registro 05 — Trabajadores eventuales (Dec. 342/92), opcional, 65 caracteres:** tipo `05` (2) · CUIL (11, N) ·
  categoría profesional (6, C) · puesto desempeñado (4, C) · fecha de ingreso AAAAMMDD (8, N: inicio de la prestación en la
  empresa usuaria) · fecha de egreso AAAAMMDD (8, N: fin de la prestación) · remuneración (15, 13 enteros y 2 decimales) ·
  CUIT del empleador (11, N: la empresa de servicios eventuales informa el CUIT de la usuaria).
- **Registro 06 — Observaciones, opcional, 93 caracteres:** tipo `06` (2) · CUIL (11) · observaciones (80, C).
- **Envío `RE`:** registros 01 y 04 obligatorios; no se aceptan 02, 03 ni 05. En el 01, identificación del envío `RE` y en
  blanco tipo de liquidación, número de liquidación y días base. En el 04, solo los empleados a modificar, con todos sus campos.

## Alcance
1. **Observación del Libro (06).** Por liquidación y empleado, hasta 80 caracteres, guardada aparte del recibo (sobrevive al
   recálculo del borrador). Se carga desde el detalle del recibo; vacía la borra. No en la primera quincena. El registro 06 va
   después del 04 del empleado.
2. **Asignaciones eventuales (05).** Para la empresa de servicios eventuales: por empleado, CUIT de la usuaria (11 dígitos
   con dígito verificador), categoría (≤ 6), puesto (≤ 4), desde y hasta (opcional). Sin superposición entre asignaciones del
   mismo empleado; desde no anterior al ingreso. En la mensual y la final, un 05 por asignación que toque el mes, después del
   04 (y antes del 06). Fecha de egreso: la de la asignación si termina dentro del mes; si no, ceros. Remuneración: la
   remuneración bruta del recibo prorrateada por los días de cada asignación dentro del mes; la última lleva el resto, así la
   suma da la bruta. SAC: sin 05.
3. **Rectificativa `RE`.** Mes y empleados elegidos: un 01 `RE` y un 04 por empleado con las bases sumadas de todas las
   liquidaciones cerradas del mes (mensual, SAC y finales; la quincena va dentro de la mensual) y los datos actuales del
   empleado (para eso se rectifica). Días trabajados: los de la mensual o la final. Errores: mes sin liquidaciones cerradas,
   mensual del mes sin cerrar, empleado sin recibos cerrados en el mes ('Sin liquidaciones cerradas de MM/AAAA: Apellido, Nombre').
   Archivo `LSD-RE-<CUIT>-<AAAAMM>.txt`.
4. **Web:** campo de observación en el detalle del recibo; panel "Asignaciones eventuales" en el empleado (como las
   reducciones); botón "Rectificativa del Libro" en Liquidaciones con mes y empleados.

## Fuera de alcance
- La empresa usuaria que informa trabajadores de una agencia (no los liquida: no tienen 02/04 propios).
- Registro 03 con período de ajuste retroactivo.
