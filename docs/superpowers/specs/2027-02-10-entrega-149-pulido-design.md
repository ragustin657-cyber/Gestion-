# Entrega 149 — pulido (diseño corto)

**Intención:** resolver los menores diferidos de E147 y E148.

- E147: índice `MovimientoTesoreria(empresaId, cajaId, fecha)` para las consultas de `disponibleCaja`; se quita el `orderBy` redundante; pruebas de pago de OP en efectivo, pago de sueldos desde caja y aprobación de rendición con fecha anterior (verificadas por mutación contra el control de hoy).
- E148: un período anterior a la última conciliación cerrada recibe el mensaje que nombra la fecha que corresponde (se quita el control genérico «posterior a la última», cubierto por el nuevo); en la web «Nueva conciliación» queda deshabilitado mientras la lista carga o si hay una conciliación abierta; pruebas del orden por `hasta` con lista desordenada.
- Queda como estaba (decisión): una caja con días ya negativos por datos anteriores rechaza egresos con fecha previa hasta cargar un ingreso; es lo correcto con esos datos.

**Enfoques:** cerrar cada diferido con su prueba (elegido) contra dejarlos en pendientes.
