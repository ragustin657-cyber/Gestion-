# Entrega 178 — pulido: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** menores de la E177, regresión E146, decisión E159 y prueba intermitente de contabilidad.
**Spec:** docs/superpowers/specs/2027-03-11-entrega-178-pulido-design.md

## Review Focus
- Texto del precio exacto: ceros a la izquierda ('0.0026'), enteros sin decimales ('1800'), negativos y cero.
- `cotizacionInvalida`: espacios, vacío y coma decimal se comportan como antes en `precioSugerido`.
- COT: el atajo a la cotización de hoy solo se activa si la de hoy funcionó (un artículo sin precio no lo activa).
- La prueba de contabilidad sigue detectando el orden inválido (enero numerado con la apertura que después se borra).

### Task 1: todo el alcance
- [x] RED→GREEN: web `moneda-oc-140` «E178: un resultado de más de un billón…»; web `pedido-precio-163` (E177 + «Número inválido»); api `cot-arba` «E178: sin cotización a la fecha…»; api `pulido-178` (E146); api `contabilidad-revision` reescrita.
- [x] tsc de api y web.
- Verificación: `timeout 280 npx jest --runInBand test/cot-arba.e2e-spec.ts test/pulido-178.e2e-spec.ts test/contabilidad-revision.e2e-spec.ts` → todo pasa.
