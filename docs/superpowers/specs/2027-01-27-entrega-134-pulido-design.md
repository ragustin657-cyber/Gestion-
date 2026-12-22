# Entrega 134: pulido (fechas en hora argentina, formatos y comisiones)

Menores de `docs/pendientes.md` que se cierran:

1. **La web toma la fecha por defecto de algunos formularios de la hora local del navegador** (§3.7). Año y mes por defecto de Posición de IVA, IIBB, Recaudaciones bancarias, Ingresos por provincia, Configuración de impuestos, Bienes Personales, Jurisdicciones CM, Ajuste por inflación y Ganancias (anual, semestral y F.1359 mensual) salen de `hoy()` (hora argentina) con `hoyAnioMes()` y `mesAnteriorAR()`.
2. **La prueba web de `hoy()` no demuestra el arreglo** (§3.7): la nueva prueba fija el reloj en 01/01/2027 02:30 UTC (31/12 23:30 en Argentina) y exige 2026-12-31, sin depender de la zona de la máquina.
3. **Campos FIJO con acentos descompuestos salen con «?»** (§3.7, E127): el valor FIJO se compone (NFC) antes de rellenar, así ocupa una posición y entra en latin1.
4. **Zona horaria de «desde» y «hasta» de la auditoría** (§3.7): la API toma un día solo como el día argentino completo (00:00 a 23:59:59.999, UTC-3) y una fecha y hora sin zona como argentina; una fecha inválida es 400. La web manda el día tal cual.
5. **Participación 0 con vendedor** (E133): la web la rechaza antes de mandar, con «Indique la participación de cada vendedor adicional»; prueba con espacios y con 0.

Fuera: «pendientes devuelve el disponible con signo» queda como está (el saldo del mismo renglón también tiene signo); «sección de pendientes bancarios con signo» sigue en la lista porque no se identificó el informe.
