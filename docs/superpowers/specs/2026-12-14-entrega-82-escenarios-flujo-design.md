# Entrega 82 — Escenarios en el flujo de fondos (pendiente 37)

## Por qué
El flujo de fondos solo proyecta lo que ya está registrado (cheques, OP, facturas por vencimiento). La gerencia quiere
ver qué pasa si los clientes pagan con su demora habitual, sumando sueldos e impuestos que todavía no están liquidados,
y comparar un escenario optimista con uno pesimista.

## Alcance
- Escenarios guardados por empresa: nombre y opciones:
  - **Demora habitual de cada cliente**: las cobranzas (y lo vencido a cobrar) se corren a la fecha de vencimiento más
    la demora promedio del cliente (días entre el vencimiento y el cobro aplicado en los últimos 12 meses, ponderada por
    importe; si no tiene historia, sin demora). Nunca antes de hoy.
  - **Ajuste de cobranzas %** y **ajuste de pagos a proveedores %** (por ejemplo, −10 % de cobranzas): se aplican a
    cobranzas y vencido a cobrar, y a proveedores y vencido a pagar.
  - **Sueldos proyectados**: con la última liquidación mensual cerrada, el neto se proyecta cada mes siguiente en el
    mismo día de pago, y las cargas sociales (contribuciones más aportes y retenciones de los recibos) el día 10 del mes
    siguiente a cada período, incluido el de la última liquidación si todavía no venció.
  - **Impuestos proyectados**: IVA a pagar promedio de las últimas 3 posiciones cerradas y el total a pagar de la
    última posición de Ingresos Brutos, cada mes siguiente a la última posición, el día 20 (IVA) y el día 15 (IIBB).
  - **Partidas manuales recurrentes**: descripción, ingreso o egreso, importe y día del mes (1 a 28), con mes desde y
    hasta opcionales (por ejemplo, un alquiler o un préstamo).
- Conceptos nuevos en el flujo: Sueldos, Cargas sociales, Impuestos, Otros ingresos, Otros egresos (en cero sin escenario).
- `GET /tesoreria/flujo` y `/tesoreria/flujo/detalle` aceptan `escenarioId`; la respuesta dice qué escenario se aplicó.
- La exportación del flujo también.
- Web: selector "Escenario" (Sin escenario y los guardados) en el flujo de fondos; editor de escenarios; las columnas
  nuevas se muestran solo si tienen algún importe.

## Reglas (decisiones mías)
- Permisos: ver y aplicar escenarios con `tesoreria.ver`; crear, modificar y eliminar con `tesoreria.operar`.
- Ajustes entre −100 % y +100 %. Hasta 30 partidas manuales.
- La demora se redondea a días enteros y se limita a 0..180 (un cliente que paga antes no adelanta el cobro).
- Los sueldos y las cargas usan la liquidación en pesos; las proyecciones no se reexpresan.
- Con alcance de sucursal (usuario limitado a una sucursal), el escenario no se aplica (como hoy, solo cajas y cheques).
- Auditoría de alta, modificación y baja. Nombre único por empresa (sin distinguir mayúsculas).
- Lo vencido a cobrar con demora: se corre a vencimiento + demora (nunca antes de hoy) y sigue en "Vencido a cobrar"
  (así "Incluir vencidos" lo sigue excluyendo).
- Cargas sociales = contribuciones patronales + descuentos de los recibos (aportes y retenciones).
- El sueldo se paga el mismo día del mes que la última liquidación (tope 28).
- Exportación: las columnas de escenario se agregan solo si se aplicó un escenario.

## Fuera de alcance
Inflación proyectada en las partidas, escenarios por moneda, cuotas de planes de pago, aguinaldo proyectado.
