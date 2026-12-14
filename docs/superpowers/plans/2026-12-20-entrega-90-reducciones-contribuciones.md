# Reducciones de contribuciones Implementation Plan

**Goal:** Reducir las contribuciones de seguridad social de los empleados en regímenes promocionales y marcarlo en el F.931 y en el Libro de Sueldos.
**Spec:** docs/superpowers/specs/2026-12-20-entrega-90-reducciones-contribuciones-design.md

## Global Constraints
- Modelo nuevo en MODELOS_DE_EMPRESA.
- Jest con --runInBand.

## Review Focus
- Vigencia en el borde: el mes desde y el mes hasta están incluidos.
- Una reducción del 100 %: las contribuciones de seguridad social no generan renglón (importe 0).
- Una reducción en un SAC o en una liquidación final.
- Superposición con una reducción abierta (sin hasta).
- La consulta de contribuciones de una liquidación en borrador muestra la reducción.

### Task 1: API
- Modelo `ReduccionContribuciones`, migración y ReduccionesService/Controller:
  - `GET/POST sueldos/empleados/:id/reducciones`
  - `DELETE sueldos/reducciones/:id`
- `calcularContribuciones(..., reduccionPct?)`.
- `ContabilizacionService.calcular` busca la reducción vigente de cada recibo.
- La marca de reducción en el F.931 y en el Libro de Sueldos.
- Test: `test/sueldos-reducciones-90.e2e-spec.ts` y un unit en `calculo.spec.ts`.

### Task 2: Web
- `TablaReducciones` y `FormReduccion` en EmpleadosPage.
- Test: `src/sueldos/reducciones-90.test.tsx`.
