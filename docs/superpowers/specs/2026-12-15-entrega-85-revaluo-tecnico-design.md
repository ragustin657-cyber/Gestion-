# Entrega 85 — Revalúo técnico de bienes de uso (diseño)

Pendiente 38 (resto): revalúo técnico. Moneda extranjera queda para la entrega 86.

## Intención
El contador registra un revalúo técnico (modelo de revaluación, RT 31) de un bien a una fecha: indica el **valor revaluado** (valor residual a esa fecha según el tasador) y, si hace falta, meses de vida útil que se agregan. El sistema contabiliza la diferencia contra la cuenta que elija (normalmente "Saldo por revalúo", en el patrimonio neto) y amortiza desde ese mes el nuevo residual en la vida que le queda.

## Enfoque elegido
Se reutiliza el mecanismo de mejoras de la entrega 84: un revalúo es un ajuste de valor desde un mes, igual que una mejora, con importe = valor revaluado − residual contable (puede ser negativo). `MejoraBienUso` gana `tipo` (MEJORA | REVALUO). Así el cálculo por tramos, la amortización por componente (fecha de origen = mes del revalúo), la baja, la planilla y el "solo se elimina el último" valen sin duplicar código.

Alternativas descartadas: tabla aparte (duplica cálculo, baja y planilla); revalúo como cuenta de amortización aparte (método de reexpresión proporcional): más fiel en la presentación pero mucho más complejo, sin pedido del usuario.

## Reglas
- POST `bienes-uso/:id/revaluos` {fecha, valorRevaluado ≥ 0, mesesAdicionales ≥ 0 (def. 0), cuentaContrapartidaId, descripcion (def. "Revalúo técnico")}. Permiso `bienes.gestionar`.
- Mismas validaciones que una mejora (activo, no anterior al alta ni a la carga inicial, no mes futuro, en orden, sin amortizaciones desde su mes, amortizado hasta el mes anterior, venta en emisión, contrapartida imputable y distinta de la cuenta del rubro, vida agotada exige meses).
- Residual contable R = valor total − amortizado vigente. Importe = V − R. Errores: 'El valor revaluado es igual al residual contable' (importe 0); 'El valor revaluado no puede ser menor que el valor residual del bien' (V < valorResidual).
- Asiento origenTipo BIEN_USO_REVALUO: importe > 0 → debe cuenta del rubro / haber contrapartida; < 0 al revés.
- Eliminar: el mismo endpoint de mejoras (última, sin amortizaciones desde su mes), contraasiento.
- Ficha: la tabla "Mejoras" pasa a "Mejoras y revalúos" con columna Tipo; botón "Revalúo técnico"; el listado/valor total incluyen los revalúos.
- Planilla anexa: columna "Revalúos" (origen) separada de altas, reexpresada desde su mes; la baja la resta. La amortización ya va por componente.
- Amortización impositiva: ignora los revalúos (no deducibles).

## Fuera de alcance (registrado)
Desafectación del saldo por revalúo a resultados no asignados a medida que se amortiza o al dar de baja (asiento manual); ajuste por inflación del saldo por revalúo.
