# Entrega 113 — Intereses: tasa por cliente, tramos, compuesto y cheques rechazados — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Ampliar la liquidación mensual de intereses (pendiente 49).
**Architecture:** Configuración en `ConfigIntereses` (tramos Json, compuesto, chequesRechazados), tasa propia en `Tercero.tasaInteresMensual`; `InteresesCalculoService.calcular` elige la tasa por renglón y suma candidatos (ND de intereses si compuesto, movimientos CHEQUE_RECHAZADO_CLIENTE si chequesRechazados). El renglón guarda `tasa` y `origenTipo`.
**Spec:** docs/superpowers/specs/2027-01-13-entrega-113-intereses-design.md

## Global Constraints
- Prioridad de tasa: cliente > tramo (mayor desdeDias ≤ días de mora al cierre) > base.
- Tramos: desdeDias entero 1..3650 sin repetir ('Tramos con días repetidos'), tasa >0 ≤100 2 decimales, máx. 10.
- Cheques: alícuota '21', comprobante `Cheque rechazado N° <numero> <banco>`; ND asociada a la factura más vieja del grupo o, si no hay, a la última FACTURA autorizada del cliente en esa moneda; sin factura: `<cliente>: No hay una factura para asociar la nota de débito`.
- PUT de configuración: los campos nuevos son opcionales y, si faltan, no cambian.

## Review Focus
- Cheque rechazado con pagos posteriores al cierre: el saldo se reconstruye igual que en facturas.
- Cliente sin intereses: también excluye sus cheques rechazados.
- Compuesto desactivado: las ND de intereses siguen sin generar intereses.
- Tramo con desdeDias mayor que la mora: no aplica.
- Configuración guardada sin tramos (pantalla vieja): no borra los tramos.

### Task 1: API
**Files:** prisma + migración; src/ventas/intereses/{dto,config.service,calculo.service,liquidaciones.service}.ts; src/terceros/dto.ts; test/intereses-113.e2e-spec.ts
- [ ] RED: tests tasa por cliente (3% → 25.41), tramos (8% desde 30 días → 100.03 y 42.35; repetidos 400), compuesto (ND vencida genera interés solo con la opción), cheques (16 días, 32.27, alícuota 21, ND autorizada).
- [ ] GREEN; `npx jest --runInBand test/intereses`.
### Task 2: Web
**Files:** apps/web/src/ventas/InteresesPages.tsx, apps/web/src/paginas/TercerosPage.tsx, apps/web/src/ventas/intereses-113.test.tsx
- [ ] Config: editor de tramos, casillas compuesto y cheques; columna Tasa en la tabla; campo tasa propia del cliente.
- [ ] `npx vitest run src/ventas src/paginas`.
