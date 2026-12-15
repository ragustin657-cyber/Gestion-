# Entrega 115 — Contracargos y cuotas con tasa a cargo del comercio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Pendiente 50 partes 3 y 4.
**Architecture:** `ContracargoTarjeta` + estado de cupón CONTRACARGO; servicio `ContracargosService` en tesorería (asiento, egreso bancario si estaba liquidado, movimiento de cuenta corriente CONTRACARGO_TARJETA_CLIENTE agregado a ORIGENES_CLIENTE). `Tarjeta.planesCuotas` + `alicuotaIvaCostoFinanciero`; propuesta de costo financiero y aviso en la importación.
**Spec:** docs/superpowers/specs/2027-01-15-entrega-115-contracargos-cuotas-design.md

## Global Constraints
- Mensajes: 'El cupón no es de un cliente: registre el ajuste a mano', 'El cupón no admite contracargo' (estado), 'La fecha del contracargo no puede ser anterior al cupón ni a su liquidación', 'Tiene cupones con contracargo', 'Planes de cuotas repetidos'.
- Aviso importación: `Costo financiero distinto del plan (esperado $X)` con X en formato es-AR.

## Review Focus
- Contracargo de un cupón liquidado cuya liquidación se anula después: bloqueado.
- Cliente que ya pagó y recibe contracargo: la deuda vuelve y se puede aplicar un recibo.
- Contracargo en mes contable cerrado: el asiento lo rechaza.
- Cupón en dólares: no existe (cupones en ARS).
- Propuesta con cupones de varias cuotas sin plan configurado: no suman.

### Task 1: API
**Files:** prisma + migración; src/tesoreria/operaciones/{contracargos.service.ts,tarjetas.controller.ts,tarjetas.service.ts,importacion-tarjetas.service.ts}; src/compras/comun.ts; src/ventas/aplicaciones/aplicaciones.service.ts; módulo; modelos-empresa; test/tarjetas-contracargos-115.e2e-spec.ts
- [ ] RED → GREEN; `npx jest --runInBand test/tarjetas test/cobranzas test/ventas-aplicaciones`.
### Task 2: Web
**Files:** apps/web/src/tesoreria/{TarjetasPages.tsx, tarjetas-115.test.tsx}
- [ ] Botón Contracargo en cupones; editor de planes y alícuota en el maestro; propuesta en la liquidación manual.
- [ ] `npx vitest run src/tesoreria`.
