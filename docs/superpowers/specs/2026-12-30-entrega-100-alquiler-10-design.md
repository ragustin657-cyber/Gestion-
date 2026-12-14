# Entrega 100 — Ganancias: deducción adicional del 10 % del alquiler (art. 85 inc. k)

## Por qué
Pendiente 46 (Ganancias cuarta), primera parte. La Ley 27.737 agregó al art. 85 el inc. k: el inquilino de su casa habitación
deduce además el 10 % de lo pagado de alquiler, sin tope, cuando el contrato está registrado (RELI). El F.1359 tiene su campo
(registro 05, campo 30, posiciones 419-433: «Alquileres … Inquilinos y Propietarios – Art. 85 inc. k) – 10 %») y hoy va en 0.

## Qué
- Nuevo tipo de deducción `ALQUILER_10`, «Alquiler de casa habitación – 10 % (art. 85 inc. k)». Se carga a mano en el F.572
  del empleado con el importe del alquiler pagado; se computa el 10 % sin tope, como deducción sin tope porcentual (baja la base
  de los topes del 5 %, igual que el 40 %).
- Va aparte del `ALQUILER` (40 % con tope de la GNI): no se deriva solo porque depende del registro del contrato, que el sistema no conoce.
- F.1359: registro 05 campo 30 con lo computado.
- Certificado de retenciones (PDF): renglón «Alquiler (10 %)».
- Web: el tipo aparece en el selector de deducciones del F.572.
- Importación del XML del SiRADIG: sin cambios (código desconocido → OTRA con aviso, como hoy).

## No
- No se valida el registro del contrato. No se cambia el 40 %.

## Enfoque
Alternativas: (a) derivar el 10 % del mismo `ALQUILER` — descartado, no todos los contratos califican; (b) tipo nuevo de carga
manual — elegido.
