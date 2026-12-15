# Entrega 105 — regímenes especiales — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** rubros exentos, deducciones y marcas de los regímenes especiales del F.1359 y el incremento del 22 % de zona patagónica.
**Spec:** docs/superpowers/specs/2027-01-05-entrega-105-regimenes-especiales-design.md

## Global Constraints
- Textos en español; importes con Decimal y 2 decimales.
- Datos viejos (F.572 sin las casillas nuevas, F.1359 sin los campos nuevos) siguen funcionando.

## Review Focus
- Zona patagónica en la mensual con tabla acumulada por semestre, en la final y en la anual/informativa: GNI, especial y cargas ×1,22, los topes de deducciones (alquiler, doméstico) sin cambio.
- Tope art. 30 del F.1359 (gravada + exenta) con los importes incrementados.
- Controles del F.1359 (total exento 04 con campos 6, 7 y 21; total 05 con 31 y 32).
- Reimportar el F.572 conserva las casillas nuevas de beneficios.
- Rubros exentos nuevos con datos viejos (enum de Prisma, DTO, web).

### Task 1: API (rubros, deducciones, marcas, zona patagónica, F.1359, certificado)
Files: prisma/schema.prisma (+migración), src/sueldos/dto.ts, ganancias/{acumulado,calculo,preparar,f572-xml,f572.service,f1359-datos,f1359-diseno,f1359.service,certificado-pdf,retencion.service,anual.service}.ts.
Tests: calculo.spec (zona patagónica ×1,22 en gni/especial; ANTARTIDA y ACTORES sin tope), e2e `test/ganancias-regimenes-105.e2e-spec.ts` (04 campos 6, 7, 21; 05 campos 31, 32; 02 marcas; 06 con zona patagónica; reimportar conserva).
Command: `npx jest --runInBand src/sueldos test/ganancias`

### Task 2: Web
Files: apps/web/src/sueldos/{ConceptosPage,GananciasPages}.tsx; test `src/sueldos/regimenes-105.test.tsx`.
Command: `npx vitest run src/sueldos`
