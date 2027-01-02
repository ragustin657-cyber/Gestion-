# Entrega 175 — pulido (cotización del precio sugerido y menores de la E174)

## Intención
Cerrar de §3 de pendientes los ítems «Monedas: los lotes mezclan cotizaciones» y «E138 formatoMoneda», y los cuatro menores de la revisión de la E174.

## Alcance
1. **Precio sugerido** (`GET /ventas/precio`, `PreciosService.sugerido`): nuevo parámetro opcional `fecha` (YYYY-MM-DD). Las cotizaciones que no vienen indicadas se buscan a esa fecha; sin fecha, a hoy, como antes. Lo mandan la web (pedido y comprobante de venta, con la fecha de la pantalla) y la facturación por lotes (con la fecha de emisión).
2. **`formatoMoneda`:** se deja con 2 decimales. Todos los importes se guardan como Decimal(18,2) en toda moneda, así que mostrar más decimales no aportaría nada (ruling).
3. **Compras:** cantidad y precio con `.finite('Número inválido')`. `1e309` en el JSON se rechaza al validar y no en el cálculo.
4. **Pruebas:** cupón «000» contra «00»; aviso con planes y cupón de 1 cuota; las pruebas del relleno de marcas limpian solo su liquidación.

## Enfoques
- Fecha en la consulta, o que la web mande las dos cotizaciones. Se elige la fecha: es un solo parámetro, y la API resuelve cada cotización como en el resto del sistema.

## Fuera de alcance
La diferencia web/API en el borde de ,5 (E173).
