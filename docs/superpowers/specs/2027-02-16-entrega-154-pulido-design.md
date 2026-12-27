# Entrega 154 — Pulido: avisos del XML del F.572 y orden de presentaciones

## Intención
El pendiente §3.2 decía que el XML del F.572 perdía sin aviso parentescos desconocidos y períodos sin mes, y que al confirmar una presentación más vieja podía reemplazar a una corregida.

## Qué cambia
- `leerF572` agrega avisos:
  - carga de familia con parentesco sin equivalente: «Carga de familia X con parentesco N sin equivalente: se guarda y no se deduce»;
  - meses fuera de 1–12: «… con meses inválidos: se toma de enero a diciembre» (sin meses no hay aviso, se toma el año);
  - períodos de otros empleadores o deducciones sin mes válido se descartan con aviso; los meses válidos de un período parcial se conservan.
- `F572Service`: si ya hay una presentación con número mayor, la que llega se omite («Presentación N anterior a la M ya cargada»), aun confirmada.

## Enfoques
1. Avisar y conservar (elegido): el usuario ve qué se ajustó.
2. Rechazar el XML entero: bloquea presentaciones válidas por un detalle.

## No objetivos
Mapear nuevos códigos de parentesco.
