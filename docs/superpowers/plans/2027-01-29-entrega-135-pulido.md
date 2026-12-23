# Entrega 135: pulido — plan

**Spec:** docs/superpowers/specs/2027-01-29-entrega-135-pulido-design.md

## Review Focus
- CSV: un campo con comillas sin número (texto) o con comillas escapadas; separadores finales que se descartan siguen alineados con las marcas de comillas.
- XLSX en presupuestos y sueldos: sin `csv` el criterio no cambia.
- Vendedor: factura de remitos sin pedido mezclados con pedidos; el propuesto inactivo (el servidor lo deja sin vendedor, la web lo muestra).
- La web después de quitar el renglón del primer pedido: el propuesto pasa al siguiente.
- Moneda sin código: que no quede un comprobante a medio emitir (el 400 sale antes de llamar a ARCA).

### Task 1: API
- Tests: `src/comun/csv-comillas.spec.ts`, `src/ventas/intereses/validar-nota.spec.ts`, `src/monedas/codigo-arca.spec.ts`, `src/auditoria/rango.spec.ts`, `test/comisiones-asignacion.e2e-spec.ts`. Run: `npx jest --runInBand csv-comillas validar-nota codigo-arca auditoria/rango comisiones-asignacion indices-inflacion/csv precios/importacion`.

### Task 2: Web
- Test: `src/ventas/pulido-135.test.tsx`. Run: `npx vitest run src/ventas src/pulido-134.test.tsx`.
