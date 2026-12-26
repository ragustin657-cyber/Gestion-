# Entrega 143 — pulido: concurrencia en conciliación y órdenes de compra; cotización con coma

**Intención:** cerrar carreras de §3.4 de `docs/pendientes.md` y menores diferidos de la entrega 142.

**Alcance:**
- Conciliación: dos altas simultáneas en la misma cuenta → una 201 y la otra 409 (antes entraban las dos). Dos importaciones simultáneas del mismo archivo → la segunda ve las líneas de la primera y no duplica. Deshacer una importación mientras se vincula una de sus líneas → entra solo una de las dos.
- Órdenes de compra: anular o cerrar una OC mientras se registra una recepción → entra solo una de las dos (antes podían entrar ambas: recepción sobre una OC anulada o cerrada).
- Web, factura de proveedor: la cotización y los importes aceptan coma decimal y punto de miles («1.050,5»); mientras falta la cotización de una factura en moneda extranjera, los renglones traídos de la OC avisan «(precio en ARS: cargue la cotización)».

**Enfoques:** bloqueo pesimista de fila (`SELECT … FOR UPDATE`) sobre la cuenta bancaria y los renglones de la OC (elegido, igual que el resto del sistema) frente a índices únicos o niveles de aislamiento serializables (requieren reintentos y no cubren los controles de superposición).

**Fuera de alcance:** los huecos entre períodos de conciliación (no se exige contigüidad).
