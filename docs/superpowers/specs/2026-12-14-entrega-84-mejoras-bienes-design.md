# Entrega 84 — Mejoras que extienden la vida útil de un bien (pendiente 38, parte 2)

## Por qué
Hoy un motor nuevo o una ampliación se carga como bien suelto o no se carga: el valor del bien y su amortización
quedan mal. Una mejora suma valor al bien y puede extender su vida útil.

## Alcance
- Mejora de un bien activo: fecha, descripción, importe, meses que agrega a la vida útil (0 o más) y cuenta de
  contrapartida. Asiento: cuenta de origen del rubro al debe, contrapartida al haber (como el alta manual).
- Amortización: desde el mes de la mejora, lo que falta amortizar (valor con la mejora − residual − acumulada al mes
  anterior) se reparte en los meses que quedan de vida útil, con los que agrega la mejora.
- Reglas (como la baja): amortización generada hasta el mes anterior, sin amortizaciones desde su mes, no anterior al
  alta ni a la acumulada de la carga inicial, en orden (no anterior a otra mejora), con vida útil agotada debe
  agregar meses (contados desde la mejora), contrapartida imputable y distinta de la cuenta del rubro.
- Eliminar: solo la última, sin amortizaciones desde su mes, con contraasiento.
- Valor total = origen + mejoras: en la ficha, el listado, la baja (asiento por el total) y la planilla anexa (la
  mejora va en altas o al inicio según su fecha, reexpresada desde su mes).
- Con mejoras no se modifican los valores del bien ni se elimina; la factura de un bien con mejoras no se anula.

## Decisiones mías
- La amortización impositiva (E44) no considera las mejoras (queda para más adelante).
- Permiso `bienes.gestionar`.
