# Entrega 172: pulido (Ganancias en recibos cerrados, aviso de la anual y pruebas)

- **Marcas de Ganancias fijas:** al cerrar una liquidación, cada renglón de concepto copia `exentoGanancias`, `rubroExentoGanancias` y `noHabitualGanancias` del concepto (columnas nuevas en `ReciboSueldoRenglon`, migración `20270317090000_recibo_renglon_marcas_ganancias`). El acumulado de Ganancias usa la copia; con null (recibos anteriores a la E172) sigue usando el concepto.
- **Aviso de final cerrada en la anual:** mira cualquier final cerrada con pago desde el 1/1 del año siguiente (no solo ese año) y no avisa si el ajuste del año ya está en otro recibo cerrado del empleado (p. ej. la mensual que lo aplicó).
- **Pruebas:** el índice por `remitoRenglonId` se busca por nombre exacto, esquema actual y columna; el grupo mixto de intereses carga la factura vencida más nueva antes que la vieja, para depender del orden por fecha.
- **Approaches:** copiar las marcas al cerrar (elegido) vs. al calcular (se recalcula en borrador igual, sin ganancia) vs. historial de cambios del concepto (más pesado).
- **Fuera de alcance:** el tipo y destino de los descuentos (retención, aportes) siguen tomándose del concepto; la fecha de ingreso con reingreso posterior necesita un historial de ingresos que no existe.
