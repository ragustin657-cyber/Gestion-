# Entrega 111 — Comisiones: asiento contable propio

Pendiente 47 ("asiento contable propio"). Autorización vigente: encadenar entregas sin pedir aprobación.

## Intención
La liquidación de comisiones de vendedores externos devenga el gasto en su mes: hoy el gasto aparece recién cuando el vendedor factura
(y en el mes de su factura). Las de empleados ya se registran por sueldos (concepto de comisiones), así que no llevan asiento propio.

## Reglas
- Plan modelo: `5.2.16 Comisiones de vendedores` (resultado negativo, comercialización) y `2.1.04.003 Comisiones a pagar` (pasivo).
  Conceptos de cuenta `COMISIONES_VENDEDORES` y `COMISIONES_A_PAGAR`.
- Al confirmar, si hay vendedores externos liquidados: un asiento a fin de mes (origen `LIQUIDACION_COMISIONES`), Debe Comisiones de vendedores /
  Haber Comisiones a pagar, por el total de los externos; `LiquidacionComisiones.asientoId`.
- Sin cuentas configuradas: la liquidación se confirma sin asiento y la respuesta trae el aviso
  `Sin asiento contable: configure las cuentas de comisiones de vendedores y comisiones a pagar`.
- Al anular: contraasiento a la misma fecha (como las posiciones de IVA e IIBB).
- Período contable cerrado: se rechaza como cualquier asiento.
- La factura del vendedor externo se imputa a Comisiones a pagar (lo dice la ayuda de la pantalla); el sistema no lo fuerza.
- Historial: número de asiento.

## Approaches
1. Asiento al confirmar por el total de externos (elegido): simple, mensual, igual que IVA/IIBB.
2. Un asiento por vendedor — descartado: más asientos sin más información (el detalle está en la liquidación).
3. Forzar la imputación de la factura de compra — descartado: la carga de compras es libre y otro circuito.
