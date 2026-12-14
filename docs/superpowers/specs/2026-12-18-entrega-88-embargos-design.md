# Entrega 88 — Embargos sobre sueldos (diseño)

Pendiente 40 (primera parte: embargos; las asignaciones familiares pagadas por el empleador van en la entrega 89).

## Intención
Cuando llega un oficio judicial, el empleador debe retener del sueldo la parte embargable y depositarla a la orden del juzgado. Hoy solo se puede cargar como descuento fijo a mano, sin límite legal, sin saldo y sin prioridad. La entrega registra los embargos por empleado y los descuenta solos en cada liquidación, respetando el límite del Decreto 484/87 y el saldo del oficio.

## Enfoque elegido
- **Modelo `Embargo`** por empleado: tipo `COMUN` o `ALIMENTOS`, juzgado, expediente, fecha del oficio, desde (AAAA-MM), monto total (obligatorio en COMUN; en ALIMENTOS no se usa), para ALIMENTOS porcentaje **o** importe mensual, levantado (fecha de levantamiento, opcional).
- **Concepto de tipo `EMBARGO`** (clase DESCUENTO) con su cuenta contable (Embargos judiciales a depositar). Sin concepto activo de tipo EMBARGO, los embargos vigentes no se descuentan y la liquidación avisa 'Hay embargos vigentes: active un concepto de embargo'.
- **Base embargable** de cada recibo (mensual, SAC o final) = remunerativo + no remunerativo − descuentos de ley − Ganancias (conceptos DESCUENTO_LEY, GANANCIAS y GANANCIAS_AJUSTE).
- **Alimentos** primero (por fecha de oficio): porcentaje de la base o importe mensual, sin el límite legal, nunca más que la base que queda.
- **Comunes** después, por fecha de oficio (prioridad del primero): cupo del recibo según el Decreto 484/87 sobre la base, con SMVM del período: base ≤ SMVM → 0; base ≤ 2 × SMVM → 10 % de (base − SMVM); más → 20 % de (base − SMVM). Cada embargo toma min(cupo restante, saldo). Saldo = monto total − lo retenido en recibos de otras liquidaciones (cerradas o en borrador).
- Un renglón por embargo: "Embargo Expte. {expediente}", con `embargoId` en el renglón.
- **SMVM**: nuevo campo `salarioMinimo` en los parámetros previsionales del mes (pantalla de Contribuciones). Si hay un embargo común vigente y no hay SMVM, error del empleado 'Falta el salario mínimo vital y móvil de MM/AAAA'.
- Vigente = desde ≤ período, no levantado antes del fin del período, y (COMUN) saldo > 0.
- La deuda queda en la cuenta del concepto y se paga desde Cargas sociales y retenciones (ya lista cualquier cuenta de deuda de la liquidación).
- **Web**: en la ficha del empleado, sección "Embargos": tabla (tipo, expediente, juzgado, monto, retenido, saldo, estado), alta, levantar y eliminar (solo sin retenciones). Campo "Salario mínimo vital y móvil" en los parámetros. Tipo de concepto "Embargo".
- **API**: `GET/POST sueldos/empleados/:id/embargos`, `POST sueldos/embargos/:id/levantar` ({fecha}), `DELETE sueldos/embargos/:id`.

## Errores
'Indique el monto total del embargo' (COMUN sin monto), 'Indique el porcentaje o el importe mensual' (ALIMENTOS sin ninguno o con los dos), 'Embargo inexistente', 'El embargo tiene retenciones: levántelo en lugar de eliminarlo', 'El embargo ya está levantado'.

## Fuera de alcance
Oficio por cuota alimentaria con atrasos (monto adicional), embargo sobre indemnizaciones con tratamiento distinto, transferencia automática al banco judicial.
