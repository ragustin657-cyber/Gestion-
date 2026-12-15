# Entrega 110 — Comisiones: varios vendedores por factura

Pendiente 47 ("varios vendedores por factura"). Autorización vigente: encadenar entregas sin pedir aprobación.

## Intención
Una venta hecha entre varios vendedores reparte su comisión. La factura tiene un vendedor principal (el actual) y hasta 5 adicionales con
su participación; la comisión de cada renglón de liquidación del comprobante se reparte en esa proporción.

## Reglas
- `ComprobanteVenta.vendedoresAdicionales` = `[{ vendedorId, participacion }]` (JSON, por defecto `[]`). Solo en facturas, con vendedor principal.
  Cada adicional activo, distinto del principal y de los demás; participación > 0; suma < 100. El principal se queda con 100 − suma.
- NC y ND copian los del asociado (como el vendedor y el porcentaje).
- La comisión se calcula como hoy con las reglas del principal (porcentaje, artículo/rubro, base, momento) y después se reparte: cada renglón
  (COBRO, ANULACION, RECHAZO, FACTURA, NOTA_CREDITO) pasa a un renglón por vendedor con comisión, neto y cobrado proporcionales, redondeados a 2
  decimales; el principal se lleva la diferencia de redondeo.
- Cada vendedor se liquida por separado: un renglón vigente por vendedor (los índices únicos incluyen al vendedor). Un vendedor que queda para el mes
  siguiente no bloquea a los otros. La anulación de un cobro descuenta a cada vendedor lo que cobró él (cobro menos sus rechazos).
- Ventas del mes (escalas y objetivos, E109): se reparten igual.

## Web
En la factura, debajo del vendedor: "Vendedores adicionales" (vendedor + %), con el % del principal calculado.

## Fuera de alcance
Pedidos y presupuestos con varios vendedores; reglas de comisión distintas por vendedor dentro de una misma factura; cambiar el reparto de un comprobante autorizado.

## Approaches
1. Reparto de los renglones al calcular (elegido): no toca la comisión al autorizar ni la emisión; cada vendedor queda con su renglón.
2. Comisión por vendedor al autorizar (tabla aparte) — descartado: duplica E107/E108 por vendedor y cambia todos los cálculos.
3. Facturas duplicadas por vendedor — descartado: no es una venta real.
