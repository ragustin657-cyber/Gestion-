# Entrega 114 — Importar liquidaciones de tarjeta y conciliar cupones — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Subir el archivo de liquidación de la procesadora y crear las liquidaciones encontrando los cupones solos (pendiente 50, partes 1 y 2).
**Architecture:** `FormatoLiquidacionTarjeta` por tarjeta (columnas como el formato de extractos, reutilizando la lectura CSV/XLSX de `conciliacion/interprete.ts`); intérprete puro `importacion-tarjetas.ts` (filas → grupos por fecha de pago + referencia, con modelos PRISMA/FISERV/MERCADO_PAGO); `ImportacionTarjetasService` hace la vista previa (busca cupones) y confirma llamando a `TarjetasService.liquidar` por grupo.
**Spec:** docs/superpowers/specs/2027-01-14-entrega-114-tarjetas-importacion-design.md

## Global Constraints
- Rutas: GET `/api/tesoreria/tarjetas/modelos-liquidacion`; GET/PUT `/api/tesoreria/tarjetas/:id/formato-liquidacion`; POST `/api/tesoreria/liquidaciones-tarjeta/importar` (multipart tarjetaId, archivo) y `/importar/confirmar` (+ grupos JSON opcional: claves fecha|número).
- Estados de fila: ENCONTRADO, NO_ENCONTRADO, IMPORTE_DISTINTO, YA_LIQUIDADO, REPETIDO. Grupo: liquidable o motivo (`Hay cupones sin conciliar`, `Liquidación ya importada`, error de fila).
- Sin formato: 400 'La tarjeta no tiene formato de liquidación configurado'.
- Permisos: importar con `tesoreria.tarjetas`; formato con `tesoreria.maestros.editar`.

## Review Focus
- Mismo número de cupón en dos lotes: se distingue por lote si el archivo lo trae.
- Archivo con cupones de otra sucursal del usuario: el error de liquidar se informa por grupo, sin frenar los demás.
- Reimportar el mismo archivo: los grupos ya liquidados salen como ya importados.
- Importes con separador de miles y negativos en descuentos (valor absoluto).
- Retención de IIBB sin jurisdicción en el formato: error del grupo.

### Task 1: API
**Files:** prisma + migración; src/conciliacion/interprete.ts (exportar lectura); src/tesoreria/operaciones/{importacion-tarjetas.ts,importacion-tarjetas.service.ts,tarjetas.controller.ts,dto.ts}; módulo; modelos-empresa; test/tarjetas-importacion-114.e2e-spec.ts
- [ ] RED: formato (sin formato 400, guardar y leer), vista previa (2 grupos, estados), confirmar (crea liquidaciones con descuentos sumados, cupones LIQUIDADO), reimportar (ya importada), IIBB sin jurisdicción.
- [ ] GREEN; `npx jest --runInBand test/tarjetas`.
### Task 2: Web
**Files:** apps/web/src/tesoreria/(página de tarjetas) + test
- [ ] Editor de formato con modelos; pantalla de importación con vista previa y confirmación.
- [ ] `npx vitest run src/tesoreria`.
