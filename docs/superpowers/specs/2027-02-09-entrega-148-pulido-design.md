# Entrega 148 — pulido (diseño corto)

**Intención:** cerrar el pendiente §3.4 «Los períodos de conciliación pueden quedar con huecos entre sí».

- Al crear una conciliación de una cuenta que ya tiene una cerrada, el período tiene que empezar el día siguiente al `hasta` de la última cerrada; si no, 409 «El período debe empezar el DD/MM/AAAA, al día siguiente de la última conciliación cerrada». Lo que caía en el hueco nunca se conciliaba y el saldo inicial propuesto (saldo final de la anterior) no correspondía.
- La primera conciliación de una cuenta puede empezar cualquier día; otras cuentas no influyen.
- Web: «Nueva conciliación» propone como «Desde» el día siguiente de la última cerrada (vacío si no hay).

**Enfoques:** exigir continuidad (elegido) contra solo avisar (deja el hueco posible) o calcular `desde` en el servidor sin pedirlo (cambia el contrato de la API).
