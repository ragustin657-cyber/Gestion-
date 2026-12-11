# Notas, anexo de gastos y juego completo — Plan (E74)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Cerrar el pendiente 32: notas por ejercicio, anexo de gastos por función y PDF único del juego completo.
**Architecture:** Modelo `NotaContable` + enum `FuncionGasto` en `CuentaContable`; anexo en `EstadosService`; `documentoPdf` multi-sección en `exportar.ts`; módulo `EstadosCompletosModule` con notas y juego completo; páginas web.
**Tech Stack:** NestJS, Prisma, pdfkit, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-11-entrega-74-notas-anexos-juego-completo-design.md

## Global Constraints
- Ver: `plancuentas.ver`; escribir notas: `contabilidad.cerrar`; función del gasto en el ABM: `plancuentas.editar`.
- Mensajes: "El ejercicio ya tiene notas", "El ejercicio anterior no tiene notas", "Hay N cuentas de gastos sin función asignada".
- Nuevos modelos en MODELOS_DE_EMPRESA; migración generada con migrate diff.

## Review Focus
- Notas de otra empresa / ejercicio inexistente (404 sin fuga entre empresas).
- Mover la primera hacia arriba o la última hacia abajo (sin cambios, sin error).
- Anexo con gastos negativos (recuperos) y cuentas inactivas con saldo.
- Juego completo de un ejercicio sin movimientos ni bienes de uso (no debe fallar).
- Texto de nota largo o con saltos de línea en el PDF (no se corta ni se superpone).

### Task 1: Notas (API)
**Files:** schema/migración, `src/contabilidad/completo/notas.service.ts`, `notas.controller.ts`, `estados-completos.module.ts`, `app.module.ts`; Test `test/contabilidad-notas.e2e-spec.ts`.
- [ ] Test: alta (orden 1,2,3), editar, mover arriba/abajo (bordes sin error), eliminar renumera, copiar del anterior y sus dos errores, 403 sin `contabilidad.cerrar`, 404 de ejercicio inexistente → FAIL.
- [ ] Implementar → PASS. Commit.

### Task 2: Función del gasto y anexo de gastos (API)
**Files:** schema/migración (enum `FuncionGasto`, `CuentaContable.funcionGasto`), plan-cuentas controller/service (alta hereda, modificar), `estados.service.ts` `anexoGastos`, controller `GET anexo-gastos` (+pdf); Test `test/contabilidad-anexo-gastos.e2e-spec.ts`.
- [ ] Test: asignar funciones, subcuenta hereda, anexo con columnas, aviso de sin clasificar, total = negativos del estado de resultados, recupero negativo, PDF → FAIL.
- [ ] Implementar → PASS. Commit.

### Task 3: Juego completo en PDF
**Files:** `exportar.ts` (`documentoPdf`, secciones de tabla y de párrafos; `tablaPdf` delega), `completo/completo.controller.ts`; `bienes-uso.module.ts` exporta `PlanillaService`; Test en `test/contabilidad-notas.e2e-spec.ts` (o propio).
- [ ] Test: `GET /contabilidad/estados/completo?ejercicioId` devuelve PDF con los 7 títulos (texto sin comprimir), ejercicio vacío no falla, nota larga con saltos → FAIL.
- [ ] Implementar → PASS. Commit.

### Task 4: Web
**Files:** `contabilidad/NotasPage.tsx`, `EstadosPages.tsx` (`AnexoGastosPage`), `PlanCuentasPage.tsx` (`camposCuenta` agrega `funcionGasto` para RESULTADO_NEGATIVO), rutas, menú; Test `contabilidad/notas-74.test.tsx`; `e2e/notas-74.spec.ts`.
- [ ] Tests vitest (notas listar/mover/copiar, anexo, camposCuenta) → FAIL; implementar → PASS; e2e; commit.
