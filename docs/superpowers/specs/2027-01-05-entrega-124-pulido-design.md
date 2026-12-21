# Entrega 124 — Pulido (archivos, correo, tarjetas y web)

Tanda de menores de §3.7 y §3.8 de `docs/pendientes.md`.

## Arreglos
1. **Archivos de texto para ARCA y bancos:** `aLatin1` en `impuestos/formato/escritor.ts` reemplaza cada carácter fuera de latin1 por uno equivalente (’ → ', – → -, € → E, … → ., o la letra base); si no hay equivalente, pone «?» por cada unidad. Así no cambia el largo de los campos fijos. Lo usan `archivo()` (SICORE, SIRE, ARBA, etc.), el Libro de Sueldos, el F.931 y el F.1359.
2. **Libro de Sueldos:** un renglón sin código ARCA dice «concepto X: no tiene código ARCA», sin repetir el código.
3. **Correo:**
   - una plantilla igual a la de fábrica, pero con saltos CRLF, se guarda como null;
   - prueba de que la clave vacía conserva la guardada;
   - el filtro de «Correos enviados» ofrece Prueba e Informe solo a quien tiene `correo.configurar`.
4. **Tarjeta corporativa:** el medio de pago descarta el número y la fecha de cheque que mande el cliente.
5. **Web:**
   - el import circular de tarjetas se resuelve con `tarjetas-datos.ts`;
   - la ayuda de la comisión dice «Vacío = usa el del rubro o el del vendedor»;
   - la ayuda de aplicaciones dice «moneda extranjera» en lugar de «dólares»;
   - la consulta de comprobantes descarta la selección del envío masivo al cambiar los filtros;
   - el pedido en pesos no manda cotización al sugerir precios.
