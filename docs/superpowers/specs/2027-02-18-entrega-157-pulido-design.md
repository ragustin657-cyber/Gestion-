# Entrega 157 — Pulido en tanda: menores de E127, E150, E153, E155 y E156

## Intención
Primera tanda grande del pulido: arreglos chicos y claros de la lista de menores, y quitar los ya resueltos con una prueba que los cubra.

## Qué cambia
- Web, Diario y libros IVA: el error de una exportación anterior desaparece al cambiar los filtros o el período.
- Web, conciliación bancaria: si la lista no carga se muestra «No se pudo cargar la lista de conciliaciones: reintente» junto al botón deshabilitado.
- Web, liquidación: `useVerGanancias` cierra el cálculo en el mismo render en que cambia la liquidación o el empleado (sin efecto).
- API, `unAnioAntes`: un «desde» que no existe en el año anterior (29/02) pasa al 01/03.
- API, F.572: enteros estrictos («12abc», «3.5» son inválidos); un número de presentación negativo se toma como sin número con aviso «Número de presentación N inválido: se toma como sin número».
- Seed: `mensajeSeed` informa cuántos roles recibieron permisos nuevos.
- Ya resueltos (se quitan de pendientes): PDF del presupuesto; numeración de la anulación del ajuste (prueba `ajuste-157`).

## Enfoques
1. Tanda de arreglos independientes, uno por pendiente, con su prueba (elegido).
2. Una entrega por pendiente: más corridas de suites para el mismo resultado.
