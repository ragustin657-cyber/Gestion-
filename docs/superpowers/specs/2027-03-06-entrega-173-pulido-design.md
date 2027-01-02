# Entrega 173: pulido (menores de la E172 y precios ínfimos convertidos)

- **Recibos cerrados antes de la E172:** migración `20270318090000_recibo_renglon_marcas_cerrados` que copia las marcas de Ganancias actuales del concepto en los renglones de liquidaciones cerradas que no las tienen.
- **Asignaciones familiares:** `sumaAsignaciones` (F.931, Libro de Sueldos, contabilización, pagos y certificado de trabajo) usa la clase y el rubro copiados en el renglón; sin copia, los del concepto.
- **Copia al cerrar:** una sola sentencia `UPDATE … FROM` por liquidación, filtrada por empresa.
- **E140:** el precio de la OC convertido a la moneda de la factura se redondea a 4 decimales (escala del precio unitario y de la sugerencia de la web), no a 6.
- **Approaches:** relleno en migración (elegido) vs. relleno al vuelo en cada lectura (se perdería al editar el concepto).
