# Entrega 127: pulido (archivos latin1, comparativo, recibo, resúmenes y web)

Lote de menores de §3 de `docs/pendientes.md`. Cada uno con su prueba.

1. Archivos latin1: Ł/ł, Đ/đ e ı pasan a su letra base. Un emoji pasa a «??», sin cambiar el largo.
2. Libro de Sueldos: los campos de texto se normalizan a NFC antes de cortarse (acentos descompuestos pegados desde macOS).
3. Libro de Sueldos: el error de cantidad faltante dice «recalcule la liquidación; si está cerrada, reábrala antes».
4. Detalle de retenciones: «Exclusión: 50 %», sin el signo repetido.
5. Rubros de artículos: la ayuda de la comisión ya no menciona «el del rubro».
6. `destino-iva.tsx` e `ImportacionTarjetas.tsx` usan `consultaOpcional` (un 200 vacío no rompe la consulta).
7. Comparativo del año anterior: el «desde» conserva el día (`unAnioAntes(d, { desde: true })`). El «hasta» sigue yendo al último día del mes.
8. PDF del recibo: los comprobantes y el efectivo en otra moneda llevan el código de la moneda (por ejemplo «USD 100,00»).
9. Prueba: una retención de Ganancias en cero no exige la cuenta del concepto.
10. Resúmenes programados: con el servidor de correo caído se corta en la primera tanda que no conectó.

Fuera de alcance (rulings): moneda sin código ARCA (no se puede alcanzar hoy); nombre del usuario existente de otra empresa (queda visible igual al agregarlo); «400 sin la ruta del campo» (el pipe ya informa `campos` con la ruta).
