# Entrega 159: pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar la tanda de menores de la spec.
**Architecture:** cambios acotados en web y en el servicio del F.572.
**Tech Stack:** React 19 + Mantine + vitest; NestJS + Prisma + jest.
**Spec:** docs/superpowers/specs/2027-02-20-entrega-159-pulido-design.md

## Global Constraints
- Textos en español; sin migraciones.

## Review Focus
- Exportar dos veces seguidas con los mismos filtros: el segundo error se muestra.
- F.572 manual (origen MANUAL) nunca dice «sin número».
- La marca interna no viaja a la web ni se pierde al corregir a mano.
- Conciliación: error que no es del API (red) también explica el botón.
- Cotización vacía o válida: sin aviso.

### Task 1: tanda E159
**Files:** web `contabilidad/ConsultasContablesPages.tsx`, `impuestos/LibrosIvaPages.tsx`, `conciliacion/ConciliacionesPage.tsx`, `sueldos/GananciasPages.tsx`, `compras/{formato.ts,FacturaProveedorPage.tsx}`; api `sueldos/ganancias/{f572.service.ts,f572-xml.ts}`; pruebas `*-159.*`.
- [x] Pruebas en rojo; cambios; verde; tsc.
- [x] Commit.
