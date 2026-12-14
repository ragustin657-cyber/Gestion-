# Entrega 87 — Datos del VEP del F.931 (diseño)

Pendiente 39.

## Intención
Después de presentar el F.931, el empleador paga con un VEP (volante electrónico de pago) que arma en el sitio de ARCA o en el home banking. El VEP pide, por cada impuesto, el código, concepto/subconcepto, período e importe. Hoy el sistema genera el archivo para SICOSS y muestra la composición de Cargas sociales a pagar, pero no da los importes por código de impuesto. La entrega arma esos **datos del VEP** del mes, listos para copiar o exportar, y deja registrar el pago contra la deuda en un solo paso.

## Enfoque elegido
Consulta `GET sueldos/vep-f931?anio&mes` (permiso `sueldos.ver`) a partir de las liquidaciones cerradas y contabilizadas del mes (la misma composición que `detalleF931`):

| Impuesto | Descripción | Origen |
|---|---|---|
| 301 | Aportes de seguridad social | aportes SS |
| 351 | Contribuciones de seguridad social | contribuciones SS |
| 302 | Aportes de obra social | aportes OS |
| 352 | Contribuciones de obra social | contribuciones OS |
| 312 | Ley de riesgos del trabajo | ART |
| 028 | Seguro colectivo de vida obligatorio | SCVO |

Concepto 019, subconcepto 019, período AAAA-MM. Se omiten los códigos con importe cero. Devuelve `{ periodo, cuit, lineas: [{impuesto, descripcion, concepto, subconcepto, importe}], total, pagado, pendiente }` (pagado = pagos de Cargas sociales del mes no anulados).

Salidas: sección "Datos para el VEP" en la pantalla de Cargas sociales (tabla con los códigos y botón "Copiar importes") y exportación xlsx/pdf (`formato=`).

No se genera el VEP en ARCA (requiere el servicio web y la clave fiscal: bloqueado como el pendiente 12). Los códigos de impuesto quedan en la sección 2 de pendientes como dato a verificar.

Alternativas descartadas: generar el VEP por webservice (bloqueado); archivo de pago masivo bancario (formato propio de cada banco, pendientes 26/56).

## Errores
'Mes inválido'; 'No hay liquidaciones cerradas de MM/AAAA' (sin liquidaciones contabilizadas).
