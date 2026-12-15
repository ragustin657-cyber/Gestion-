# Entrega 106 — Ganancias de cuarta: autorretención (RG ARCA 5683/25)

Pendiente 46, «autorretención». La RG 5683/25 permite al trabajador pagar con VEP (impuesto 11, concepto 708) el impuesto que el empleador no le retuvo.
El F.1359 v2.0 lo informa en el registro 08 campo 8 «Impuesto auto-retenido RG 5683» [76, 90], y el saldo es subtotal − autorretenido − pagos a cuenta.

## Qué se construye
1. **Carga:** en el F.572 del empleado (sección manual, como beneficios y ajustes), lista de autorretenciones {mes del pago, importe}. Se conserva al reimportar el XML.
2. **Cálculo:** lo autorretenido hasta el mes descuenta el impuesto como un pago: en la retención mensual y final (no se retiene lo que el empleado ya pagó) y en el saldo de la anual e informativa. La hoja muestra el renglón «Impuesto autorretenido (RG 5683/25)».
3. **F.1359:** registro 08 campo 8 con el autorretenido; saldo = subtotal − autorretenido − pagos a cuenta; control del saldo actualizado.
4. **Certificado:** fila «Impuesto autorretenido (RG 5683/25)» cuando no es cero.
5. **Web:** editor de autorretenciones en el F.572 (Mes del pago, Importe autorretenido, Agregar/Quitar), renglón en la hoja, conteo en el resumen.

## Fuera de alcance
- Generar el VEP (lo hace el trabajador en ARCA).
