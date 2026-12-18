# Entrega 122 — Pulido (tanda grande)

Menores de `docs/pendientes.md` §3, varias áreas. También se sacan del documento los que ya estaban resueltos en entregas anteriores (verificados en el código).

## API
1. **Libro de Sueldos:** con el CUIT de la empresa vacío o inválido, 400 «Cargue un CUIT válido de la empresa para generar el Libro de Sueldos» (antes 500). Un valor que no entra en el registro 03 nombra el concepto («Apellido, Nombre: concepto 120: …: valor fuera de rango»).
2. **Concepto de descuento:** al crearlo no queda exento de Ganancias ni con rubro (la edición ya lo corregía).
3. **Duplicados de factura de compra:** solo un duplicado del número (tercero, tipo, letra, punto de venta y número) se informa como «Este comprobante ya fue cargado»; otro duplicado de base va al filtro global. `conUnicidad` acepta los campos de la restricción.
4. **Límite de crédito con saldo a favor:** «saldo a favor $500,00 − este comprobante $1.210,00 = deuda $710,00» en vez de «deuda $-500,00».
5. **Claves foráneas:** `Tercero.cobradorId` → Cobrador (al borrar, null), `MonedaEmpresa.monedaCodigo` → Moneda, `FormatoLiquidacionTarjeta.tarjetaId` → Tarjeta (al borrar, se borra). La migración limpia huérfanos antes.

## Web
6. Selector de cheques: un total por moneda.
7. Libro de Sueldos: archivo `LSD-AAAAMM-TIPO-<id>.txt` (dos del mismo mes no se pisan).
8. Observaciones de vacaciones con tope de 200 caracteres.
9. El cálculo de Ganancias se cierra al cambiar de recibo.
10. Tabla de ABM sin claves de React duplicadas.
