# Entrega 89 — Asignaciones familiares pagadas por el empleador (pendiente 40, segunda parte)

## Intención
Hay empresas que todavía pagan las asignaciones familiares en el recibo y las compensan con lo que deben a la seguridad social (fondo compensador). Hoy se pueden cargar como concepto no remunerativo exento de Ganancias, pero:
- el asiento las manda a gasto de sueldos;
- el F.931 las informa como no remunerativo y deja en cero "Asignaciones familiares pagadas";
- el VEP y las cargas sociales no las descuentan;
- los embargos las toman como base, aunque son inembargables (Ley 24.714).

## Qué es una asignación familiar
Un concepto **no remunerativo** con rubro exento de Ganancias **Asignaciones familiares** (ya existe en el maestro). No hay campo nuevo. Al guardar un concepto con ese rubro y clase distinta de no remunerativo: "Las asignaciones familiares deben ser un concepto no remunerativo".

## Comportamiento
1. **Asiento:** el importe de las asignaciones se debita a Cargas sociales a pagar (compensación) en lugar de Sueldos y jornales.
2. **F.931 y Libro de Sueldos:** campo "Asignaciones familiares pagadas" con la suma del empleado. Las asignaciones salen de "Conceptos no remunerativos" y de la remuneración total.
3. **Cargas sociales:** el detalle muestra "Asignaciones familiares compensadas" en negativo y, si hay, el saldo a favor. El devengado de la cuenta queda neto porque el asiento la debita, más el saldo a favor: lo que se muestra es lo que se debe a ARCA. El crédito con ANSES queda como saldo deudor de esa misma cuenta.
4. **VEP:** se compensan primero contra las contribuciones de seguridad social (351) y el resto contra los aportes de seguridad social (301), sin bajar de cero. Si todavía sobra, el resultado lo informa como `saldoAFavor` y la web avisa: "Las asignaciones superan la seguridad social: el saldo a favor se reclama a ANSES".
5. **Embargos:** la base excluye las asignaciones.

## Fuera de alcance
- Topes por categoría y montos de ANSES: los importes los carga el usuario con novedad o concepto fijo.
- El cálculo automático por hijo.
