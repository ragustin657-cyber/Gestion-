# Entrega 94: feriados y vacaciones en días hábiles — plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** feriados, convenios con vacaciones hábiles y días adicionales.
**Architecture:** modelo Feriado + servicio/controlador `feriados`; campos nuevos en Convenio y VacacionPeriodo; `diasHabiles` y adicionales en `calculo.ts`; vacaciones.service y liquidaciones.service usan `diasSaldo`.
**Tech Stack:** NestJS, Prisma, React/Mantine.
**Spec:** docs/superpowers/specs/2026-12-24-entrega-94-feriados-habiles-design.md

## Global Constraints
- Mensajes del spec textuales. Nuevo modelo en MODELOS_DE_EMPRESA. Jest `--runInBand`.

## Review Focus
- Período hábil que cruza un fin de semana y un feriado.
- Editar un período existente tras cambiar el convenio a hábiles.
- Final con período del mes del egreso recortado, convenio hábil.
- Feriado de otra empresa no afecta el cómputo.
- PUT de convenio sin los campos nuevos conserva los valores.

### Task 1: API
**Files:** schema + migración `20270130090000_feriados_vacaciones_habiles`; Create `src/sueldos/feriados.service.ts`, `feriados.controller.ts`; Modify `calculo.ts`, `vacaciones.service.ts`, `liquidaciones.service.ts`, `maestros.service.ts`, `dto.ts`, `sueldos.module.ts`, `prisma/modelos-empresa.ts`; Test `test/sueldos-feriados-94.e2e-spec.ts`, unit en `calculo.spec.ts`.
**Produces:** `diasHabiles(desde: Date, hasta: Date, feriados: Set<string>): number`; `diasVacacionesCorresponden(ingreso, egreso, anio, adicionales = 0)`; `DatosFinal.diasVacacionesAdicionales?: number`; período salida con `diasSaldo`.
- [ ] Unit: `diasHabiles(lun 2026-12-07, dom 2026-12-13, {'2026-12-08'})` = 4; adicionales suman solo con ≥183 días.
- [ ] E2E: feriados CRUD y errores; convenio hábil + 3 adicionales → corresponden 17 (empleado con 5 años → 21+3=24 según ingreso); período 07/12–13/12 con feriado 08/12 → dias 7, diasSaldo 4, tomados 4; convenio corrido → diasSaldo = dias; final con adicionales paga más vacaciones no gozadas.
- [ ] RED, implementar, GREEN, commit.

### Task 2: Web
**Files:** `VacacionesPage.tsx`, `ConveniosPage.tsx`, `comun.ts`; Test `src/sueldos/feriados-94.test.tsx`.
- [ ] Test: `TablaFeriados` lista y llama onQuitar; `FormFeriado` envía {fecha, descripcion}; columna "7 (4 hábiles)"; `VacacionesConvenio` envía {vacacionesHabiles, diasVacacionesAdicionales}.
- [ ] RED, implementar, GREEN, commit.
