# Entrega 137 — pulido (menores de la entrega 136)

**Por qué:** cerrar los menores diferidos de la revisión de E136.

**Alcance:**
1. `comun/importe.ts`: redondeo a centavos simétrico (-1,235 → «-$ 1,24»), null/undefined como 0, nunca «-0,00».
2. Los PDF y mensajes que armaban «$ ${importeAR(x)}» pasan a `pesosAR` (certificado de Ganancias, recibo de sueldo, recibo de cobro, comisiones, resumen de cuenta, correo de cobranzas, obligación FCE). Una prueba impide que vuelvan.
3. Web `formatoMoneda`: redondea antes del signo (sin «-$ 0,00»). `monedaFce` debajo de los imports.
4. Prueba del catálogo de monedas en los dos sentidos y en su propio `it`.

**No objetivos:** los mensajes de validación con «$1.234,00» sin espacio (pagos, compras, límite de crédito) quedan como están: es un estilo uniforme entre ellos.

**Approaches:** reutilizar `pesosAR` (elegido) frente a corregir cada formateador local.
