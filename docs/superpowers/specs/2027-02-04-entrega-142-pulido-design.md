# Entrega 142 — pulido: informe de conciliación, saldo inicial de vacaciones y precios convertidos

**Intención:** resolver menores diferidos de las entregas 139 y 140 y una prueba floja de §3.5 de `docs/pendientes.md`.

**Alcance:**
- Informe de conciliación: una línea del banco con importe 0 no aparece en «Créditos del banco» ni en «Débitos del banco». La prueba de cuadre compara contra `saldoLibros` en vez de un valor fijo.
- Saldo inicial de vacaciones: tres PUT simultáneos para el mismo empleado y año responden los tres 200 y dejan una sola fila (antes se aceptaba 400).
- Factura de proveedor (web): los renglones traídos de una OC o recepción guardan su precio y moneda de origen. Al cambiar la moneda o la cotización de la factura, el precio se recalcula; si el usuario editó el precio a mano, se respeta. La etiqueta «(precio convertido de X)» sigue a la moneda actual.

**Enfoques:** para el recálculo, (a) guardar el origen en el renglón y reconvertir con un efecto sobre moneda y cotización (elegido); (b) bloquear el cambio de moneda con renglones de OC, más simple pero obliga a borrar y volver a cargar; (c) recalcular siempre, que pisaría precios editados a mano.

**Fuera de alcance:** el redondeo a 4 decimales de la web frente a los 6 de la API.
