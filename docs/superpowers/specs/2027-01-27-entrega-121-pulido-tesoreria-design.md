# Entrega 121 — Pulido: compras y tesorería

Menores de `docs/pendientes.md` §3.4.

1. **Tercero sin tipo:** un `PATCH` que deja al tercero sin ser proveedor ni cliente, combinando lo enviado con lo guardado, da 400 «Debe ser proveedor, cliente o ambos».
2. **Caja con valores:** no cambia de moneda si tiene movimientos o cheques («La caja tiene movimientos: no se puede cambiar la moneda»), ni de sucursal si tiene efectivo o cheques en cartera («La caja tiene efectivo o cheques: no se puede cambiar de sucursal»).
3. **Arqueo:** una caja inactiva da 400 «La caja está inactiva».
4. **Régimen de Ganancias:** al cambiar su código, los proveedores que lo usaban pasan al código nuevo en la misma transacción (en vez de avisar). Si el régimen ya tiene retenciones registradas, el código no se puede cambiar (revisión: el acumulado del mes y el SICORE buscan por código).
5. El lote vacío de ARBA y la periodicidad ya estaban resueltos: se sacan del documento.
