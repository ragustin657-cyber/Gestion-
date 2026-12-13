# Entrega 83 — Bienes de uso: centro de costo por bien y componentes (pendiente 38, parte 1)

## Por qué
La amortización se contabiliza toda sin centro de costo, así que los informes por centro no ven el gasto de los bienes.
Y un bien grande (un camión, una máquina) tiene partes con vida útil propia (motor, cubiertas) que hoy se cargan
como bienes sueltos sin relación.

## Alcance
- **Centro de costo por bien**: opcional; sale del renglón de la factura de proveedor o se elige en el alta manual
  o inicial; se puede cambiar siempre (rige para las amortizaciones siguientes). El renglón de gasto del asiento de
  amortización y el del residual en la baja llevan el centro del bien. Debe existir y estar activo.
- **Componentes**: un bien puede ser componente de otro (un solo nivel). Cada componente tiene su valor y su vida
  útil y se amortiza solo. La ficha del principal lista sus componentes y la del componente su principal. Se vincula
  y desvincula siempre.
  - No se puede dar de baja (ni vender) el principal con componentes activos: "Dé de baja primero los componentes
    del bien N° X".
  - Un componente no puede tener componentes; un bien con componentes no puede ser componente; no a sí mismo; el
    principal no puede estar dado de baja.

## Fuera de alcance (entregas siguientes)
Mejoras que extienden la vida útil, revalúo técnico, bienes en moneda extranjera.

## Decisiones mías
- Cambiar el centro o el principal no exige anular amortizaciones (no cambian importes).
- El listado devuelve centroCostoId y bienPadreId; la web muestra el principal en el listado.
