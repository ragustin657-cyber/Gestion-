# Entrega 139 — pulido (diseño corto)

Menores de `docs/pendientes.md` que resuelve:

1. Informe de conciliación (PDF y Excel): los movimientos del banco pendientes de registrar se separan en «(−) Créditos del banco pendientes de registrar» y «(+) Débitos del banco pendientes de registrar»; todas las secciones muestran importes sin signo y el sentido va en el título (también los débitos registrados no debitados). Las secciones cuadran: extracto + créditos − débitos − créditos del banco + débitos del banco = libros.
2. E138: la prueba de aislamiento del correo verifica que la clave cifrada de A no cambia al guardar B; la hoja de Ganancias usa `pesosAR` sin envoltorio.
3. E133: prueba web que renderiza una nota de crédito con asociado y verifica que la leyenda del vendedor es la descripción accesible del campo «Comprobante asociado».

Approaches: para (1) se consideró dejar una sola sección con signo y aclarar el título; se eligió separar porque el informe en papel se lee como suma y resta, sin signos.
