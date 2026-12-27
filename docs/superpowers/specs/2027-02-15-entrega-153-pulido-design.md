# Entrega 153 — pulido: roles de la demo, op.ver en la cuenta corriente y menores de E152

## Intención
Cerrar tres pendientes de §3 y los menores baratos de la revisión de E152.

## Objetivos
- `sembrarDemo` sobre una demo existente agrega a cada rol de la demo los permisos de `ROLES` que le falten (nunca quita; solo la empresa «Demo S.A.»). Resuelve «El rol Facturación de demos ya existentes no recibe `intereses.liquidar`».
- Cuenta corriente de proveedores (web): sin `op.ver`, las filas de órdenes de pago y anticipos se muestran como texto, sin abrir el detalle.
- Libros IVA de Impuestos (web): el error de exportar se muestra y se borra en el siguiente intento; Libro IVA Compras de Compras borra el error anterior al reintentar.
- Menores de E152:
  - cuenta corriente con desde > hasta → 400 «La fecha desde no puede ser posterior a la fecha hasta»;
  - no entran pagos aplicados a documentos con fecha posterior a «hasta»;
  - Diario con formato distinto de xlsx/pdf → «Formato inválido: use xlsx o pdf», aunque falten las fechas;
  - `rango` de libros IVA de Impuestos se reemplaza por `periodoObligatorio`.
- pendientes: quitar «El tiempo de respuesta del login…» (resuelto en E36 con hash ficticio y límite de intentos).

## No objetivos
- Recalcular la cuenta corriente sin cargar toda la historia.
- Ocultar el nombre de un usuario existente al agregarlo por email.

## Enfoques
1. Sincronizar roles en `sembrarDemo` (elegido: alcanza solo a la demo y se repite sin costo).
2. Migración SQL por nombre de rol (descartado: daría el permiso al rol «Facturación» de empresas reales).
3. Dejarlo documentado (descartado: la demo es lo que se muestra).
