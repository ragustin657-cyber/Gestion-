# Entrega 174 — pulido (compras a 4 decimales, importación de tarjetas, reabrir sueldos)

## Intención
Cerrar menores de §3 de `docs/pendientes.md` y de la revisión de la E173.

## Alcance
1. **Compras:** `cantidad` y `precioUnitario` de los renglones (`zRenglonBase`, órdenes y comprobantes) se redondean HALF_UP a 4 decimales en decimal exacto al validar. El importe, lo guardado y el control de 3 vías usan el mismo valor (cierra §3.4 «más decimales que la escala» y la comparación con el precio sin redondear de la E173). Una cantidad que redondea a 0 se rechaza con «Debe ser mayor a cero».
2. **Tarjetas, importación de liquidaciones:**
   - una tarjeta sin planes de cuotas no avisa «Costo financiero distinto del plan»;
   - la tarjeta se lee una vez y no una vez por grupo (`costoFinancieroDe`, sincrónico);
   - los cupones se buscan en la base por número normalizado, sin ceros a la izquierda y solo de esa tarjeta, en vez de cargar todos.
3. **Sueldos:** pruebas de que reabrir deja los renglones sin marcas de Ganancias (el recálculo del borrador dentro de la misma transacción ya los rehace) y de que el relleno de la E173 no toca borradores.

## Enfoques
- Redondear en el DTO o rechazar más de 4 decimales. Se elige redondear, porque la web puede mandar valores con arrastre de coma flotante.
- Para el aviso: omitirlo sin planes, o también con cupones de 1 cuota. Se elige omitirlo solo sin planes, porque un costo en 1 cuota con planes cargados sí es raro y merece aviso.

## Fuera de alcance
La diferencia web/API en el borde de ,5 (coma flotante en la web).
