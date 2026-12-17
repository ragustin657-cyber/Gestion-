# Entrega 117 — Correo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** facturas y recibos por mail, registro y confirmación de lectura, servicios masivos y resúmenes programados.
**Architecture:** `CorreoEnviado` registrado en `ConfigCorreoService.enviar`; `MailVentasService` (comprobantes y recibos); PDF de recibo con pdfkit; nuevo informe programado `RESUMENES_CUENTA` que usa `MailCobranzasService`.
**Tech Stack:** NestJS 11, Prisma 6, nodemailer, pdfkit; React 19 + Mantine 7.
**Spec:** docs/superpowers/specs/2027-01-17-entrega-117-correo-design.md

## Global Constraints
- Masivo: hasta 50 por vez. Pausa entre mails 0 a 10 s.
- Endpoint público de lectura sin datos de la empresa; token de 32 bytes aleatorios.

## Review Focus
- Un mail que falla queda registrado como ERROR con el motivo y no rompe el registro de los demás.
- Token de lectura inexistente o repetido: responde la imagen igual y no revela nada.
- Comprobante sin CAE o anulado / recibo anulado: el comprobante sin CAE no se manda; el recibo anulado sale con la leyenda.
- Envío programado de resúmenes cuando el creador perdió el permiso de cobranzas: error guardado, no manda.
- Aislamiento por empresa del registro y del píxel.

### Task 1: API — registro, lectura, PDF de recibo, mails de comprobantes y recibos
**Files:** prisma + migración; src/correo/*; src/ventas/recibos/{pdf-recibo.ts,…}; src/ventas/comprobantes/mail-ventas.service.ts + rutas; test/correo-117.e2e-spec.ts
- [ ] `npx jest --runInBand test/correo test/cobranzas-mail test/informes-envios test/ventas-recibos`.
### Task 2: API — envío programado de resúmenes de cuenta
**Files:** src/informes/envios/*; test/correo-117.e2e-spec.ts
- [ ] mismo comando.
### Task 3: Web
**Files:** configuración de correo (plantillas, lectura, proveedores, pausa); botones "Enviar por mail" en comprobante y recibo; mail masivo de comprobantes; página "Correos enviados"; tipo en envíos programados.
- [ ] `npx vitest run src/correo src/ventas src/informes`.
