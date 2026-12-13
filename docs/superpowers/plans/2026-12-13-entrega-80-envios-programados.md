# Envíos programados de informes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** mandar por mail informes de gestión con una frecuencia, sin entrar al sistema.
**Architecture:** modelo `EnvioProgramado`; `ExportarInformesService.archivo()` arma el Excel/PDF que hoy arma el controlador (lo usan ambos); `EnviosProgramadosService` (ABM, enviar ahora, `procesarPendientes(ahora)`), y un temporizador cada 5 minutos que corre `procesarPendientes` salvo `ENVIOS_PROGRAMADOS=off`. Cada envío corre en un contexto CLS con los permisos actuales de quien lo creó.
**Tech Stack:** NestJS, Prisma, nestjs-cls, nodemailer (TransporteMemoria en pruebas), React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-13-entrega-80-envios-programados-design.md

## Global Constraints
- Mensajes exactos del spec. Jest solo `--runInBand`. Modelo en MODELOS_DE_EMPRESA. Permiso `informes.programar`.

## Review Focus
- Dos procesos a la vez no mandan dos veces (toma condicional).
- Creador sin acceso o sin informes.ver → error guardado, no se manda, el próximo envío avanza.
- Mensual día 28 y semanal: el próximo envío calculado desde el día programado, no desde la hora real (sin corrimientos).
- Un envío de otra empresa no se ve ni se edita (404).
- Período "mes anterior" en enero → diciembre del año anterior.

### Task 1: API
**Files:** prisma schema + migración `20270119090000_envios_programados`; `src/informes/exportar-informes.service.ts`; `src/informes/envios/{envios.service.ts,envios.controller.ts,calendario.ts}`; `informes.module.ts`; `packages/shared/src/permisos.ts`; seed demo; Tests `test/informes-envios.e2e-spec.ts`, `src/informes/envios/calendario.spec.ts`.
**Produces:** `proximoEnvio(desde: string /*AAAA-MM-DD*/, frecuencia, dia): string`, `periodoDe(periodo, hoy: string): {desde, hasta}`; REST `GET/POST /informes/envios`, `PUT/DELETE /informes/envios/:id`, `POST /informes/envios/:id/enviar`, `POST /informes/envios/procesar` no (solo servicio).
- [ ] calendario.spec: diaria, semanal (lunes→lunes siguiente), mensual 28, mes anterior en enero, últimos 7 días.
- [ ] e2e: alta valida destinatarios/informe/día; enviar ahora manda el adjunto (xlsx) a cada destinatario y registra último envío; procesarPendientes manda los vencidos una sola vez aunque se llame dos veces en paralelo y avanza el próximo; creador sin permiso → error guardado; sin config de correo → error guardado; otra empresa 404; sin permiso informes.programar 403.
- [ ] RED, implementar, GREEN, commit.

### Task 2: Web
**Files:** `apps/web/src/informes/EnviosProgramadosPage.tsx`, ruta `/informes/envios`, menú "Envíos programados"; Test `apps/web/src/informes/envios-80.test.tsx`; e2e `e2e/informes-envios.spec.ts`.
- [ ] Test: lista con próximo y último envío y error; alta con modal (informe, período, frecuencia, día, destinatarios separados por coma); Enviar ahora llama al endpoint.
- [ ] RED, implementar, GREEN, commit.
