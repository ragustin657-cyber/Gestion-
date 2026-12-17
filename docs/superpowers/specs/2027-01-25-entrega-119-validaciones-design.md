# Entrega 119 — Pulido: validación de entradas

## Por qué
Varios menores de `docs/pendientes.md` §3 son la misma falla: un parámetro mal formado (fecha inexistente, id que no es UUID, mes no numérico) llega hasta la base y el usuario ve un error 500, o una fecha como `2026-02-30` se acepta y se corre al mes siguiente.

## Qué
1. **Red de seguridad global:** el filtro de errores de Prisma traduce `PrismaClientValidationError` (valor de tipo incorrecto en la consulta: fecha inválida, número `NaN`) a 400 «Parámetro inválido» y `P2023` (UUID mal formado) a 400 «Identificador inválido». Se registra un aviso en el log para detectar validaciones faltantes.
2. **Fecha estricta única:** `zFechaIso` (texto) y `zFecha` (Date) en `src/comun/esquemas.ts` rechazan fechas que no existen en el calendario. Reemplazan a los esquemas que solo miraban el formato (sueldos, tesorería, tarjetas, monedas, bienes de uso, correo, ajuste impositivo, cobranzas, conciliación).

## Menores que resuelve
- `GET /sueldos/cargas-sociales/pagos` con mes no numérico (500).
- Parámetros de consulta inválidos en listados, pendientes y filtros de órdenes de pago (500).
- Filtros de fecha de la auditoría con fecha inválida (500).
- Fechas inexistentes aceptadas.
- Libros en Excel/PDF con fecha inválida (500); contracargo con fecha inválida (500, E115); `/estados/completo` con ejercicio no UUID (500).
- `GET /ventas/precio` ya validaba los identificadores (se quita del documento).

## Fuera de alcance
Fechas de terceros (`z.coerce.date`) y la zona horaria de los filtros de auditoría.
