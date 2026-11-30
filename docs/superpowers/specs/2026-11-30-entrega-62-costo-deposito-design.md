# Entrega 62 — Costo por depósito (diseño)

## Intención
Hoy el costo promedio es único por artículo: todas las salidas, de cualquier depósito, se valúan a ese promedio, y Existencias calcula el valor de un depósito con él. Cuando los depósitos compran a precios distintos (por ejemplo, una sucursal del interior con flete), ese costo único distorsiona el costo de lo vendido de cada uno.

La entrega 62 agrega el **costo promedio propio de cada depósito**, activable por empresa. Es el ítem 23 de `docs/pendientes.md` (sección 1.3). El usuario eligió el enfoque A, activable.

## Objetivos
- **Casilla nueva *Costo por depósito*** en la configuración de stock (`ConfigStock.costoPorDeposito`, apagada por defecto). Apagada, todo sigue exactamente como hoy.
- **Con la casilla encendida:**
  - cada depósito lleva cantidad, valor y promedio por artículo;
  - las salidas (ventas, remitos, salidas manuales, devoluciones al proveedor y otras) se valúan al promedio del depósito;
  - las entradas suman al valor de su depósito;
  - la transferencia sale al promedio del origen y entra con ese mismo importe al destino, cuyo promedio se recalcula.
- **Ajustes de costo** (diferencias de precio de compra, NC/ND de compra, devoluciones al proveedor): se reparten entre los depósitos según la cantidad que tenga cada uno.
- **Regularizaciones por stock negativo:** por depósito.
- **El promedio general del artículo** (`Articulo.costoPromedio`, el que usan las listas de precios) y el total contra Mercaderías no cambian de significado: valor total sobre cantidad total.
- **Consultas:**
  - Existencias: valor y costo promedio por depósito;
  - kardex filtrado por depósito: saldo de valor de ese depósito;
  - valuación a una fecha: total y apertura por depósito.

## No objetivos
- Costo por lote: sigue siendo un no-objetivo (E61).
- Cuentas contables de Mercaderías por depósito: un solo concepto `MERCADERIAS`.
- Listas de precios con costo por depósito: el costo para precios sigue siendo el promedio general.
- Recalcular hacia atrás los costos de operaciones ya registradas.

## Anti-objetivos
- Que con la casilla apagada cambie cualquier importe o asiento.
- Que la suma de los valores por depósito difiera del valor del artículo (`Articulo.stockValor`).
- Que la valuación deje de coincidir con el Mayor de Mercaderías.

## Enfoques
- **A (elegido): promedio por depósito activable.** Los movimientos que hoy no tienen depósito (ajustes de costo y regularizaciones) pasan a tener uno por depósito cuando la casilla está encendida. Así la suma de movimientos por depósito sigue siendo exacta.
- **B: siempre encendido.** Descartada: cambia los costos de las empresas que no lo necesitan.
- **C: solo informativo**, al promedio general. Descartada: ya existe.

## Diseño

### 1. Modelo
- `ConfigStock.costoPorDeposito Boolean @default(false)`.
- `SaldoStock.valor Decimal(18,2) @default(0)`: valor del artículo en el depósito. Solo se mantiene con la casilla encendida. El promedio del depósito es `valor / cantidad`, con cantidad mayor a cero. Si no, se usa el promedio general.

### 2. Encender y apagar
- **Al encender** (`PUT /api/stock/config { costoPorDeposito: true }`), en la misma transacción y para cada artículo con algún saldo:
  - `SaldoStock.valor = cantidad × costoPromedio`, redondeado, también para cantidades negativas;
  - el resto, para que la suma dé exactamente `stockValor`, va al depósito de mayor cantidad (por id si empatan). *(Decisión mía.)*
- **Reclasificación de cero** *(decisión mía)*, para que las sumas de movimientos por depósito coincidan con `SaldoStock.valor` en el kardex y la valuación por depósito:
  - por cada depósito se registra un movimiento `AJUSTE_COSTO` de cantidad 0, `origenTipo: 'COSTO_POR_DEPOSITO'` e importe = valor inicializado menos la suma de sus movimientos anteriores;
  - un movimiento sin depósito por el total opuesto;
  - la suma es cero y no hay asiento.
- Queda en la auditoría.
- **Al apagar:** se deja de mantener `SaldoStock.valor`. Volver a encender lo reinicializa.
- *(Decisión mía: no se guarda una historia del cambio aparte de la auditoría.)*

### 3. Motor (con la casilla encendida)
- **Salida** sin costo dado: se valúa con la cantidad y el valor del depósito (`s0`, `vDep`), con la misma regla que hoy a nivel artículo:
  - si sale todo o más de lo que hay: el valor completo más el excedente al promedio del depósito, o al general si el depósito no tiene;
  - si no: `vDep × c / s0`.
- **Entrada:** `vDep += importe`.
- **Regularización solo por depósito:** la del artículo deja de correr con la casilla encendida, y el total del artículo es la suma de los depósitos. Un artículo puede quedar en cantidad 0 con valor si sus depósitos tienen signos opuestos; cada depósito se regulariza cuando se mueve. *(Decisión mía.)* Usa las mismas reglas que hoy, pero sobre el saldo del depósito:
  - una entrada que cubre un saldo negativo deja el depósito al costo de la entrada;
  - un depósito que queda en cero no conserva valor.
  - El movimiento `REGULARIZACION` lleva el `depositoId`.
  - El total del artículo se sigue manteniendo como la suma de los depósitos.
  - Los asientos no cambian de forma: las regularizaciones siguen yendo al costo de lo vendido.
- **Movimiento de solo importe con depósito** (una anulación, o la reclasificación): suma a ese depósito, sin otras reglas.
- **Movimiento de solo importe (`AJUSTE_COSTO`, cantidad 0)** sin depósito:
  - se reparte entre los depósitos con cantidad positiva, en proporción a su cantidad;
  - el último toma el resto;
  - se generan **un movimiento por depósito**, cada uno con su `depositoId`.
  - Sin depósitos con cantidad positiva, va entero al depósito de mayor cantidad, con su `depositoId`. Si el artículo no tiene ningún saldo, queda sin depósito como hoy. *(Decisión mía; `repartir` ya manda al costo de lo vendido lo que no tiene stock.)*
  - No hay un tope por depósito: el tope de una baja sigue siendo el del artículo (`repartir`). Un depósito puede quedar con valor negativo en casos raros. *(Decisión mía; costo: un depósito con valor negativo hasta su próxima regularización.)*
- **Transferencia:** sin cambios en el código del documento, porque la salida ya informa su costo y la entrada usa ese importe. Con `regularizar: false` como hoy: tampoco regulariza por depósito, ni en la anulación. Un destino negativo se regulariza en su próxima entrada normal.
- **Anulaciones** (`revertirOrigen`): copian el `depositoId` de cada movimiento.
  - Las de `AJUSTE_COSTO` por depósito se revierten por depósito.
  - Una anulación sin depósito (de antes de encender) se reparte como un ajuste nuevo.
  - Con la casilla apagada, el nivel depósito se ignora.
- **Con la casilla apagada,** el motor hace exactamente lo de hoy (anti-objetivo).

### 4. Consultas
- **Existencias:** por depósito, `valor` (de `SaldoStock.valor`) y `costoPromedio` del depósito. El total sigue siendo `stockValor`. Con el filtro de depósito, cantidad y valor de ese depósito. Con la casilla apagada, como hoy (al promedio general).
- **Kardex con filtro de depósito:** con la casilla encendida muestra el saldo de valor y el costo del depósito; apagada, como hoy (sin saldo de valor).
- **Valuación** a una fecha: agrega la apertura por depósito, que es la suma de movimientos con `depositoId`. Los movimientos sin depósito anteriores a encender la casilla se muestran en una fila *Sin depósito*. El total y el control contra el Mayor no cambian.
- **Inventario físico (sobrante):** entra al promedio del depósito, o al general si el depósito no tiene stock.

### 5. Pantallas
- **Configuración de stock:** casilla *Costo promedio por depósito*, con una explicación y una confirmación al encenderla (`Se valuará el stock de cada depósito al costo promedio actual`).
- **Existencias:** columna de costo y valor por depósito (en el detalle por depósito).
- **Kardex:** saldo de valor por depósito con el filtro.
- **Valuación:** apertura por depósito.

## Restricciones
- Campos nuevos en su propia migración; desplegar en las tres bases.
- Con la casilla apagada, toda la suite actual pasa sin cambios.
- Lotes y series (E61/61b) siguen funcionando igual: el lote no tiene costo propio.

## Lo que queda al constructor
- Cómo se ordena el reparto del `AJUSTE_COSTO` (por id de depósito).
- El redondeo de la inicialización.
- Si el cálculo de la valuación por depósito se hace con `groupBy`.
