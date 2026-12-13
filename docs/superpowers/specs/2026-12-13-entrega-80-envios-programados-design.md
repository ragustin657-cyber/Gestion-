# Entrega 80 — Envíos programados de informes (pendiente 36, parte 2)

## Por qué
La dirección quiere recibir los informes de gestión por mail sin entrar al sistema (por ejemplo, las ventas del mes
anterior cada día 1, o la antigüedad de clientes todos los lunes).

## Alcance
- Envíos programados por empresa: nombre, informe, opciones, período, formato, frecuencia, destinatarios, activo.
- Informes: ventas, márgenes, antigüedad de clientes, antigüedad de proveedores, rotación de stock.
- Opciones: agrupar (ventas: cliente/artículo/mes; márgenes: artículo/cliente) y moneda (pesos, moneda de hoy, dólares).
- Período relativo al día del envío, en días completos (termina ayer, porque el envío sale apenas empieza el día):
  mes anterior, mes en curso hasta ayer (el día 1, el mes anterior completo), últimos 7 y últimos 30 días.
  La antigüedad usa como corte el último día del período. (Revisión E80.)
- Formato: Excel o PDF, el mismo archivo que la exportación manual.
- Frecuencia: diaria, semanal (día de la semana 1=lunes..7=domingo) o mensual (día 1 a 28).
- Destinatarios: de 1 a 10 mails válidos.
- Pantalla "Envíos programados" (Informes): lista con próximo envío, último envío y último error; alta, edición,
  activar/pausar, "Enviar ahora" y baja.

## Reglas (decisiones mías)
- Permiso nuevo `informes.programar` (administrar los envíos; también exige `informes.ver`); quien modifica un envío pasa a ser su responsable; se agrega al rol Administrador existente y al Contador demo.
- El envío se arma con los permisos que tiene **hoy** quien lo creó en esa empresa: si ya no tiene acceso activo o
  le falta `informes.ver`, no se envía y queda el error "El usuario que programó el envío ya no puede ver informes".
- Un proceso del servidor revisa cada 5 minutos los envíos activos con próximo envío vencido (fecha ≤ hoy en Argentina);
  se puede apagar con `ENVIOS_PROGRAMADOS=off` (las pruebas lo apagan y llaman al proceso directamente).
- Antes de enviar, el envío se "toma" con una actualización condicional del próximo envío, para que dos servidores no
  lo manden dos veces. El próximo envío avanza aunque falle (no hay reintentos automáticos que llenen buzones);
  el error queda visible y se puede "Enviar ahora".
- "Enviar ahora" no cambia el próximo envío.
- Asunto: "<nombre> — <razón social>"; cuerpo con el informe, el período y la empresa; adjunto el archivo.
- Sin configuración de correo: error "Configure el correo de la empresa".
- Auditoría de alta, modificación y baja.

## Fuera de alcance
Horario del envío (sale en la primera revisión del día), otros informes (contables, tablero), envíos por WhatsApp.
