# Entrega 166 — pulido de pruebas (tarjetas, contracargos, PDF en euros, robustez de esperas)

**Intención:** cerrar los minors de pruebas de E161, E162 y E165 sin cambiar código de producción.

**Alcance (pendientes §3.8):**
- E162: la carrera «anular OP / pagar resumen» pasa a dos pruebas determinísticas (con el consumo bloqueado, el primero en la cola gana), una por cada orden.
- E162: contracargo de un cupón **liquidado** con fecha en mes cerrado: 400, sin movimiento de banco, sin contracargo, cupón sin cambios; en mes abierto sí debita.
- E162: un **recibo de ventas** (no un cobro de Tesorería) aplicado al débito del contracargo; el recibo aplicado no se anula hasta deshacer la aplicación.
- E161: la prueba del PDF en euros lee el texto con el intérprete de PDF de la app (`textosPdf`, pdf2json).
- E165: la prueba del helper de bloqueos falla con el error del titular en vez de colgarse; las esperas de «Calcular» y OP/resumen esperan los pedidos si la espera falla.

**Fuera de alcance:** 3.7 «email existente muestra el nombre de otra empresa» (el nombre del usuario es global: es una decisión de modelo).

**Approaches:** carrera determinística con helper de bloqueos (elegido) vs. repetir la carrera N veces (lo anterior, no garantiza cubrir ambos órdenes).
