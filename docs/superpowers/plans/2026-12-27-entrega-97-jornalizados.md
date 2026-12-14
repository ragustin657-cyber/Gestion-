# Entrega 97 — Jornalizados por día u hora Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** categorías remuneradas por jornal o por hora, liquidadas con los días u horas cargados como novedad.

**Architecture:** `Categoria.remuneracion` (enum `FormaRemuneracion`); `EmpleadoCalc.remuneracion`; `liquidarMes` toma las unidades de las novedades `DIAS_TRABAJADOS`/`HORAS_TRABAJADAS`; el mensual equivalente alimenta antigüedad completa, valor hora, vacaciones y la mejor remuneración (remuneracionMesCompleto carga 25 días u horas mensuales).

**Tech Stack:** NestJS 11, Prisma 6, React 19 + Mantine 7.

**Spec:** docs/superpowers/specs/2026-12-27-entrega-97-jornalizados-design.md

## Global Constraints
- Enum `FormaRemuneracion { MENSUAL DIARIA HORARIA }`, default MENSUAL. Novedad: `DIAS_TRABAJADOS`, `HORAS_TRABAJADAS`.
- Mensajes exactos de la spec.

## Review Focus
- Mensualizado sin cambios (regresión de sueldos completa).
- Jornalizado sin novedad: básico 0 y aviso con el legajo.
- Liquidación final de un jornalizado: indemnización con mensual equivalente.
- Vacaciones de jornalizado: paga jornal × días y no descuenta.
- Cambio de remuneración de la categoría con novedades cargadas: la validación es al guardar novedades; el cálculo ignora la novedad que no corresponde.

---

### Task 1: Cálculo (calculo.ts)
- [ ] Tests en `src/sueldos/calculo.spec.ts` (describe E97): DIARIA 20 jornales × 10000 = 200000 con antigüedad 2 años 1 % → 4000; horas extra 50 % valor hora = (250000+5000)/200 × 1,5; ausencia no aplica; HORARIA 160 h × 1500; vacaciones 10 días DIARIA = (250000+antig)/25×10 sin descuento; remuneracionMesCompleto DIARIA = 250000 + antig; sin novedad básico 0.
- [ ] Implementar; GREEN; commit.

### Task 2: API (schema, migración, novedades, liquidación, maestros)
- [ ] e2e `test/sueldos-jornalizados-97.e2e-spec.ts`: categoría HORARIA/DIARIA vía API (crear/modificar, listado); novedades con validaciones; mensual con jornalizado (básico, aviso sin novedades); final de jornalizado.
- [ ] Implementar; GREEN; commit.

### Task 3: Web
- [ ] Categoría con Select "Remuneración"; escala con etiqueta según remuneración; novedades "Días trabajados"/"Horas trabajadas" en la liquidación. Test `src/sueldos/jornalizados-97.test.tsx`.
