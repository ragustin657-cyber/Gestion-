# Entrega 81 — Tableros configurables (pendiente 36, parte 3)

## Por qué
Cada persona de la dirección mira cosas distintas: el dueño quiere caja y ventas, el contador saldos de cuentas,
el comercial clientes y artículos. Hoy el tablero de dirección es uno solo y fijo.

## Alcance
- "Mis tableros": cada usuario arma, por empresa, hasta 10 tableros con nombre, eligiendo qué componentes ve y en qué orden;
  uno puede quedar como predeterminado (es el que abre el tablero de dirección).
- Componentes: los del tablero actual (ventas, margen bruto, cobranzas vencidas, deuda vencida, stock valorizado,
  resultado contra presupuesto, ventas por mes, principales clientes, principales artículos) y dos nuevos:
  - **Disponibilidades**: saldo de cajas y cuentas bancarias a la fecha hasta, en pesos (las cuentas en moneda
    extranjera a la cotización de esa fecha); solo con permiso `tesoreria.ver`.
  - **Saldo de una cuenta contable** (o de un rubro, sumando sus subcuentas): saldo acumulado del ejercicio que
    contiene la fecha hasta; solo con permiso `plancuentas.ver`. Se pueden agregar varias.
- Hasta 20 componentes por tablero.
- El tablero "Estándar" (el actual) sigue existiendo y no se puede modificar.
- En dólares, los componentes nuevos se dividen por la cotización de la fecha hasta (como los saldos, E79);
  en moneda de hoy se muestran nominales (son saldos a esa fecha).

## Reglas (decisiones mías)
- API `GET/POST /informes/tableros`, `PUT/DELETE /informes/tableros/:id` (solo los del usuario en la empresa; otro → 404),
  `GET /informes/indicadores?hasta&moneda&disponibilidades=true&cuentas=id,id` para los componentes nuevos.
- Marcar uno como predeterminado desmarca el anterior del mismo usuario y empresa.
- Mensajes: "Puede tener hasta 10 tableros", "Elija entre 1 y 20 componentes", "Cuenta contable inexistente",
  "Componente inválido".
- Sin permiso para un componente nuevo, el indicador vuelve `null` y la tarjeta muestra "Sin permiso".
- Sin ejercicio que contenga la fecha, el saldo de cuenta vuelve `null` ("Sin ejercicio").
- Web: en el tablero, un selector "Tablero" (Estándar y mis tableros), y "Personalizar" abre un editor con la lista
  de componentes (agregar, quitar, subir, bajar), el nombre y "predeterminado".

## Fuera de alcance
Tableros compartidos entre usuarios, gráficos nuevos, arrastrar y soltar.
