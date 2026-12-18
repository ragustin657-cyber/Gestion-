# Entrega 120 — Pulido correo y tarjetas Implementation Plan

**Goal:** resolver los menores de correo y tarjetas de §3.8.
**Spec:** docs/superpowers/specs/2027-01-26-entrega-120-pulido-correo-tarjetas-design.md

## Global Constraints
- Mensajes en castellano.

## Review Focus
- La web de configuración de correo sigue guardando bien (manda todos los campos; un campo ausente ya no resetea).
- Un usuario con `correo.configurar` sigue viendo todo; con `venta.ver` filtrando por tipo PRUEBA recibe vacío.
- El medio TARJETA_CORPORATIVA no genera movimientos de tesorería.

### Task 1: Correo
Test: `test/pulido-120.e2e-spec.ts` (3 tests de correo). Modify: `src/correo/dto.ts`, `src/correo/config-correo.service.ts`.

### Task 2: Tarjetas y tesorería
Test: `test/pulido-120.e2e-spec.ts` (descripciones), `test/tarjeta-corporativa-116.e2e-spec.ts` (2 tests «revisión E120»). Modify: `consultas.service.ts`, `tarjetas.service.ts`, `tarjetas-corporativas.service.ts`, `pagos/ordenes/pago.service.ts`.
