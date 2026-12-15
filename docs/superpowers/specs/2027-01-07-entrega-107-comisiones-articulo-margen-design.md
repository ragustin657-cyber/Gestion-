# Entrega 107 — Comisiones: porcentaje por artículo o rubro y comisión sobre el margen

Pendiente 47 (primera parte): «porcentaje por artículo o rubro» y «comisión sobre lo facturado o sobre el margen» (la parte del margen; la base «facturado» va en la entrega siguiente con escalas y objetivos).

## Hoy (E24)
El vendedor tiene un porcentaje; la factura lo copia al autorizarse (`comisionPct`) y la comisión de cada cobro es neto proporcional × porcentaje.

## Qué se construye
1. **Porcentaje por artículo o rubro:** `Articulo.comisionPct` y `RubroArticulo.comisionPct` (opcionales, 0 a 100). El porcentaje de un renglón es el del artículo; si no tiene, el de su rubro; si no, el del vendedor del comprobante.
2. **Base de la comisión del vendedor:** `Vendedor.baseComision` NETO (como hoy) o MARGEN: neto del renglón menos cantidad × costo promedio del artículo al autorizar (en la moneda del comprobante, con su cotización); un margen negativo da 0. Renglones sin artículo: margen = neto.
3. **Comisión del comprobante:** al autorizar (factura o ND con vendedor) se guarda `ComprobanteVenta.comisionImporte` = Σ base del renglón × porcentaje del renglón, con los netos de los renglones llevados al neto del comprobante (descuento general). Los comprobantes viejos (sin `comisionImporte`) siguen con neto × `comisionPct`.
4. **Liquidación:** la comisión de un cobro = lo cobrado (en pesos) × `comisionImporte` / total del comprobante. El detalle muestra el porcentaje efectivo (comisión / neto).
5. **Web:** «Comisión (%)» en el artículo y en el rubro; «Base de la comisión» (Neto / Margen) en el vendedor.

## Fuera de alcance
Escalas, objetivos, base facturado, varios vendedores y asiento (entregas siguientes).
