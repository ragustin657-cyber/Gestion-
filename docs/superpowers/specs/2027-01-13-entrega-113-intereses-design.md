# Entrega 113 — Intereses: tasa por cliente, tramos, interés compuesto y cheques rechazados

Pendiente 49. Amplía la liquidación mensual de intereses por mora (E27/E29).

## Qué se pide
- **Tasa por cliente:** un cliente puede tener su propia tasa mensual, que reemplaza a la de la empresa.
- **Tasa por tramo:** la empresa define tramos por días de mora (p. ej. desde 1 día 3 %, desde 61 días 5 %). La tasa de un comprobante es la del tramo de mayor "desde" que no supere los días de mora al cierre del mes (cierre − vencimiento). Sin tramo aplicable se usa la tasa base.
- **Interés compuesto:** opción de la empresa. Activada, las notas de débito de intereses impagas también generan intereses (capitalización mensual). Desactivada (por defecto), sigue como hoy.
- **Intereses sobre cheques rechazados:** opción de la empresa. Activada, la deuda por cheque rechazado (movimiento CHEQUE_RECHAZADO_CLIENTE) genera intereses desde la fecha del rechazo, igual que una factura vencida.

## Decisiones
- Prioridad: tasa del cliente > tramo > tasa base. El cliente "sin intereses" sigue excluido.
- El renglón guarda la tasa aplicada (`tasa`) y el origen (`origenTipo`: VENTA o CHEQUE_RECHAZADO_CLIENTE). `comprobanteId` guarda el id del cheque en ese caso.
- Cheques: alícuota de IVA 21 % (tasa general; no hay operación gravada asociada). Descripción "Cheque rechazado N° X Banco".
- La nota de débito se asocia a la factura vencida más vieja del grupo; si el grupo solo tiene cheques, a la última factura común (no FCE ni de exportación) autorizada del cliente en esa moneda; sin factura, error con el nombre del cliente (se puede excluir).
- Interés compuesto: dentro del mes el cálculo sigue lineal (días/30); la capitalización es mensual vía las ND de intereses.
- Tramos: `desdeDias` entero 1..3650, sin repetidos, tasa >0 ≤100 con 2 decimales, hasta 10 tramos.
- Tasa del cliente: >0 ≤100, 2 decimales, vacío = sin tasa propia.

## Fuera de alcance
Fórmula exponencial diaria; períodos asociados de ARCA en lugar de comprobante asociado.
