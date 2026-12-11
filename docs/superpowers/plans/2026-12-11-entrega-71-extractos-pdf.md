# Entrega 71: extractos bancarios en PDF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Importar extractos en PDF con el mismo formato de columnas que CSV/XLSX.
**Architecture:** `leerPdf` en `conciliacion/interprete.ts` (pdf2json 4.1.1, build CommonJS) arma renglones y columnas por posición; el intérprete omite en PDF los renglones sin fecha. Enum `TipoArchivoExtracto.PDF`, modelo `GENERICO_PDF`, validación `%PDF-`.
**Spec:** `docs/superpowers/specs/2026-12-11-entrega-71-extractos-pdf-design.md`

## Review Focus
- Columnas vacías (débito o crédito) no deben correr las demás.
- Renglones de título, «Saldo anterior» y totales no deben dar error ni importarse.
- PDF escaneado o archivo que no es PDF: 400 claro.
- PDF subido a una cuenta con formato CSV/XLSX: 400.
- Varias páginas: orden conservado.

### Task 1: API (intérprete, formato, migración) — tests `src/conciliacion/interprete-pdf.spec.ts`, `test/conciliacion-importacion.e2e-spec.ts` (E71).
### Task 2: Web (opción PDF, acepta .pdf) — test `apps/web/src/conciliacion/extractos-pdf-71.test.ts`.
