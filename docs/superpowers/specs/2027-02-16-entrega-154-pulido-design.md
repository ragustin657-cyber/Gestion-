# Entrega 154 — Pulido: avisos del XML del F.572 y orden de presentaciones

## Intención
El pendiente §3.2 decía que el XML del F.572 perdía sin aviso parentescos desconocidos y períodos sin mes, y que al confirmar una presentación más vieja podía reemplazar a una corregida.

## Qué cambia
- `leerF572` agrega avisos:
  - carga de familia con parentesco sin equivalente: «Carga de familia X con parentesco N sin equivalente: se guarda y no se deduce»;
  - mes desde inválido → enero, mes hasta inválido → diciembre, cada uno con su aviso; un rango invertido se conserva (no deduce, como antes) y se avisa (sin meses no hay aviso, se toma el año);
  - períodos de otros empleadores o deducciones sin mes válido se descartan con aviso; de un período parcial se conservan los meses válidos y se avisa «se descartan los meses fuera de 1 a 12».
- `F572Service`: si ya hay una presentación con número mayor, la que llega se omite («Presentación N anterior a la M ya cargada»), aun confirmada.

## Enfoques
1. Avisar y conservar (elegido): el usuario ve qué se ajustó.
2. Rechazar el XML entero: bloquea presentaciones válidas por un detalle.

## No objetivos
Mapear nuevos códigos de parentesco.
