# Entrega 151 — pulido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** cerrar los menores de tarjetas, correo y conciliación del spec.
**Architecture:** cambios puntuales en `contracargos.service.ts` (propuesta), `envios.service.ts` (corrida en curso y aviso) y `conciliaciones.service.ts` (referencias por movimiento).
**Tech Stack:** NestJS + Prisma, jest e2e.
**Spec:** docs/superpowers/specs/2027-02-13-entrega-151-pulido-design.md

## Global Constraints
- Mensajes en castellano; 404 «Cupón inexistente»; 400 «El envío ya está en curso».

## Review Focus
- Cupones repetidos en la propuesta no deben dar 404.
- Una corrida del programador que falla debe liberar `enCurso`.
- OP con dos transferencias a la misma cuenta: referencia por importe.
- OP con cheque propio no diferido y transferencia en la misma cuenta.
- Aviso con clientes sin nombre en la agenda.

### Task 1: pulido E151
**Files:** los tres servicios; tests `test/pulido-151.e2e-spec.ts`, `test/correo-151.e2e-spec.ts`, `test/tarjeta-corporativa-116.e2e-spec.ts`, `src/informes/envios/resumenes-smtp.spec.ts`.
- [x] Pruebas RED (propuesta, correo, aviso, referencia OP).
- [x] Implementación; pruebas GREEN.
- [x] Commit.
