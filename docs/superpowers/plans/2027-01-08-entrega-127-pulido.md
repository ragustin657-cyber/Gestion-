# Entrega 127 pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** resolver 10 menores de §3.
**Spec:** docs/superpowers/specs/2027-01-08-entrega-127-pulido-design.md

## Global Constraints
- Mensajes en castellano; los largos de los archivos de ancho fijo no cambian.

## Review Focus
- Un «hasta» que no es fin de mes, con `desde: true` en el comparativo: los rangos no se superponen ni dejan huecos.
- Otros archivos latin1 (SICORE, SIRE, ARBA, F.931) cuyos textos podrían llegar sin NFC.
- Recibo con una factura en dólares aplicada y efectivo en pesos: total y filas coherentes.
- Resúmenes: una tanda con una mezcla de omitidos por conexión y por otros motivos no debe cortar.
- `consultaOpcional` en ImportacionTarjetas: un formato inexistente (404 o vacío) muestra el formulario vacío.

### Task 1: API (latin1, LSD, comparativo, recibo, resúmenes, prueba de Ganancias)
Tests: escritor.spec, lsd-diseno.spec, fechas.spec, pdf-recibo.spec, resumenes-smtp.spec, ganancias-liquidacion e2e, lsd-liquidacion e2e, correo-117 e2e.

### Task 2: Web (exclusión, ayuda del rubro, consultas opcionales)
Tests: pulido-127.test.tsx, pulido-123.test.tsx.
