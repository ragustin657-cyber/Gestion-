# Entrega 118 — Monedas además de ARS y USD (ítem 52)

**Por qué:** hoy solo se opera en pesos y dólares: los formularios, las validaciones, la búsqueda de cotización y los códigos de ARCA tienen ARS/USD fijos. Hay empresas que facturan o compran en euros, reales u otras monedas.

## Qué hace
1. **Catálogo de monedas** (global): ARS, USD y las principales con su código de ARCA (EUR 060, BRL 012, UYU 011, CLP 033, PYG 029, BOB 031, MXN 010, CAD 018, GBP 021, CHF 009, JPY 019, CNY 064). `Moneda` suma `codigoArca`.
2. **Monedas habilitadas por empresa** (`MonedaEmpresa`): ARS y USD siempre; las demás se habilitan en Monedas y cotizaciones (permiso `moneda.editar`). `GET /monedas` devuelve el catálogo con `habilitada`; `PUT /monedas/:codigo` `{ habilitada }`. ARS y USD no se deshabilitan. Deshabilitar no toca lo ya cargado: solo impide documentos nuevos.
3. **Validación:** los documentos (OC, factura de proveedor, pedido, comprobante de venta, lista de precios, caja y cuenta bancaria, anticipo de OP, cotización) aceptan cualquier moneda habilitada; otra → 400 `La moneda XXX no está habilitada`.
4. **Cotización por moneda:** toda búsqueda de cotización usa la moneda del documento (no "USD" fijo); se cargan cotizaciones de cualquier moneda habilitada distinta de ARS.
5. **Lógica general:** donde el código decía "si es USD" pasa a "si no es ARS": conversión a pesos, listas de precios (conversión entre monedas vía pesos: precio × cot(origen) ÷ cot(destino)), facturación por lotes, saldos por moneda en cuentas corrientes (ARS y USD siempre, más las que tengan saldo), mails y PDFs (símbolo: $, US$ o el código).
6. **Orden de pago:** admite una sola moneda extranjera (comprobantes, medios y anticipo): mezclar → 400 `Una orden de pago admite una sola moneda extranjera`.
7. **ARCA:** factura electrónica (WSFE, WSFEX), QR y libro IVA digital usan el `codigoArca` de la moneda.

## No hace (reglas)
- Los informes "en dólares" y el flujo de fondos siguen con USD como moneda de referencia.
- FCE (WSFECred) sigue en pesos.
- No se cargan cotizaciones automáticas.

## Web
Hook de monedas habilitadas para todos los selectores de moneda; el campo cotización aparece para toda moneda que no sea ARS; pantalla de monedas con el catálogo (habilitar/deshabilitar) y cotizaciones de las habilitadas; formato de importes con el símbolo correspondiente.
