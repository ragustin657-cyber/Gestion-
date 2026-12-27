# Entrega 156 — Pulido: F.572 sin número y «hasta» inválido

## Intención
Menores diferidos de E154/E155 del F.572.

## Qué cambia
- `f572.service.ts`: un XML sin número de presentación guarda el número ya cargado (no 0), así una presentación vieja posterior se sigue omitiendo; el aviso de ya importada dice «Presentación sin número ya importada».
- `f572-xml.ts`: sin «hasta» el período es un solo mes; «hasta» 0 o no numérico descarta el período con aviso.

## Enfoques
1. Conservar el número cargado (elegido): mantiene la protección de orden sin tocar el modelo.
2. Rechazar archivos sin número: SiRADIG siempre lo trae, pero rechazar rompería cargas manuales de prueba.

## No objetivos
El parpadeo del cálculo de Ganancias (E155) queda diferido.
