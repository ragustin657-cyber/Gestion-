# Entrega 136 — pulido (menores de E128, E132, E135 y monedas)

**Por qué:** terminar menores diferidos de `docs/pendientes.md` §3.

**Alcance:**
1. Formato de importes argentino en un solo módulo (`apps/api/src/comun/importe.ts`): `importeAR`, `pesosAR` («-$ x» para negativos, nunca «$ -x»), `menosAR`. Reemplaza los formateadores repetidos (Ganancias, tarjetas, pagos de sueldos, conciliación, importación de tarjetas, PDFs).
2. Restas de la hoja de Ganancias «-$ x» en el PDF y en la web (antes «- $ x»).
3. E135: import sin uso de `monedaArca`; el 400 con vendedor del pedido inactivo y adicionales dice «del pedido» (no «habitual»); la web no muestra un propuesto inactivo (el servidor factura sin vendedor); `filasCsv` ignora un «;» dentro de comillas al elegir separador.
4. Monedas: `monedaDesdeArca` en shared (inversa de `MONEDAS_ARCA`); la lista de FCE recibidas usa la moneda real (antes todo lo que no era DOL salía en pesos); prueba de que el catálogo `Moneda.codigoArca` coincide con `MONEDAS_ARCA`.

**No objetivos:** unificar los formateadores de cantidades y porcentajes; cambiar el formato de la web.

**Approaches:** un módulo común reutilizado (elegido) frente a corregir solo el aviso de Ganancias (deja la repetición) o leer los códigos de ARCA de la base (más consultas, y el catálogo ya coincide).
