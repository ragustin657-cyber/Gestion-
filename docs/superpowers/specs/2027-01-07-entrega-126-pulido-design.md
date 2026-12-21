# Entrega 126 — Pulido (sueldos y web común)

## Arreglos
1. **Recibo en PDF:** con más de 22 renglones, el original y el duplicado van en hojas separadas. Antes el duplicado se pisaba.
2. **Asiento de sueldos:** si la retención de Ganancias (concepto de tipo GANANCIAS o GANANCIAS_AJUSTE, con importe distinto de 0) no tiene cuenta contable, el cierre da 400: «El concepto X (nombre) no tiene cuenta contable: asígnele la de retenciones de Ganancias a depositar». Antes iba sin aviso a cargas sociales.
3. **Panel de novedades:** muestra solo los conceptos fijos generales y los del convenio del empleado.
4. **Cliente web:**
   - una respuesta que no es JSON da un `ErrorApi` con el estado («El servidor respondió con un error (502)»);
   - `nullSi404` vuelve null solo ante un 404.
5. **Pantallas de Ganancias:** las tablas y el F.572 muestran el error de la consulta, en vez de «sin cargar», cuando falla la red.
