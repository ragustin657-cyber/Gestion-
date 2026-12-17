# Entrega 117 — Correo

**Por qué:** ítem 51 de pendientes. Ya existen la configuración SMTP (E28), el resumen de cuenta por mail individual y masivo (E28) y los envíos programados de informes (E80). Falta mandar facturas y recibos por mail, saber qué se mandó y si se leyó, usar servicios de envío masivo y programar el envío de resúmenes a clientes.

## Qué hace
1. **PDF del recibo** (`GET /ventas/recibos/:id/pdf`): empresa, cliente, número, fecha, comprobantes cancelados, valores (efectivo, cheques, transferencias, cupones), retenciones, total y la leyenda ANULADO si corresponde.
2. **Mail de comprobantes y recibos:**
   - individual: `POST /ventas/comprobantes/:id/mail` y `POST /ventas/recibos/:id/mail` con destinatario, asunto y cuerpo opcionales (por defecto el email del cliente y las plantillas);
   - masivo de comprobantes: `POST /ventas/comprobantes/mail-masivo` con hasta 50 ids; los sin email o sin CAE se omiten con motivo; una caída del servidor corta el resto (como el masivo de resúmenes);
   - plantillas propias en la configuración de correo: asunto y cuerpo del comprobante (`{cliente}`, `{comprobante}`, `{total}`, `{vencimiento}`, `{empresa}`) y del recibo (`{cliente}`, `{recibo}`, `{total}`, `{empresa}`), con textos por defecto.
3. **Registro de correos enviados** (`CorreoEnviado`): cada mail que sale por la configuración de la empresa (prueba, resumen, comprobante, recibo, informe programado) queda con tipo, destinatario, asunto, origen, estado (ENVIADO o ERROR con el motivo), fecha y usuario. Consulta `GET /correo/enviados` (permiso `correo.configurar` o `venta.ver`, filtros por tipo y fechas).
4. **Confirmación de lectura** (opción de la configuración):
   - pide acuse de lectura al cliente de correo (encabezado `Disposition-Notification-To` con el remitente);
   - si el servidor tiene `URL_PUBLICA`, agrega al mail una imagen invisible `GET /api/correo/leido/:token` (pública, sin datos) que marca la fecha de lectura del registro. Sin `URL_PUBLICA`, solo el acuse.
5. **Servicios de envío masivo:** la configuración ofrece valores precargados de SendGrid, Mailgun, Amazon SES, Brevo, Gmail y Microsoft 365 (servidor, puerto y usuario sugerido); se envía por su SMTP. Opción de pausa entre mails del masivo (0 a 10 segundos) para respetar los límites del proveedor.
6. **Envío programado de resúmenes de cuenta:** nuevo tipo de envío programado `RESUMENES_CUENTA` (en la pantalla de envíos programados): en la fecha programada manda el resumen de cuenta a cada cliente con saldo vencido y email, con los permisos de quien lo programó (necesita `cobranzas.gestionar`). Los destinatarios del envío reciben un aviso con la cantidad enviada y omitida.

## No hace
- API HTTP propia de cada proveedor (se usa su SMTP, que todos ofrecen).
- Rebotes ni bajas (los informa el proveedor en su panel).
- Envío automático al autorizar cada factura.

## Approaches
- **A (elegida):** todo sobre el SMTP existente con un registro de envíos y píxel opcional. Reutiliza E28/E80 y funciona con cualquier proveedor.
- B: integrar la API HTTP de cada proveedor (estado de entrega y rebotes): una integración por proveedor, con credenciales que no tenemos para probar.
- C: solo acuse de lectura por encabezado: depende del cliente de correo del destinatario y casi nunca se responde.
