# Entrega 138 — pulido (comisión del artículo, correo, menores de E137)

**Por qué:** cerrar menores de `docs/pendientes.md` §3.8 y los diferidos de E137.

**Alcance:**
1. Comisiones: `DatosArticulo` tipa `comisionPct`; las tablas web de artículos y de rubros muestran la columna «Comisión» (propia o «—»).
2. Correo: pruebas de la pausa entre mails masivos (`controlarPausa`) y del aislamiento entre empresas de la configuración.
3. E137: `centavos` en `packages/shared`, usado por `comun/importe.ts` y la web (`formatoMoneda`); sin envoltorios sin uso; los PDF importan `importeAR` y `pesosAR` del mismo módulo.

**No objetivos:** el nombre de un usuario existente visto desde otra empresa (necesita un nombre por empresa: cambio de esquema).

**Approaches:** columna con helper común (elegido) frente a duplicar el render en cada página.
