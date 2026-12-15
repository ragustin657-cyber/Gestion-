# Entrega 114 — Tarjetas: importar liquidaciones y conciliar cupones automáticamente

Pendiente 50 (primeras dos partes: importar liquidaciones de Prisma, Fiserv y Mercado Pago; conciliación automática).

## Qué se pide
Hoy la liquidación de tarjeta se carga a mano: se eligen los cupones pendientes y se tipean arancel, IVA, retenciones y neto. Se quiere subir el archivo de liquidación que entrega la procesadora (Prisma/Payway, Fiserv/First Data, Mercado Pago) y que el sistema encuentre solo los cupones y arme las liquidaciones.

## Diseño
- **Formato por tarjeta** (`FormatoLiquidacionTarjeta`, uno por tarjeta), como el formato de extractos: tipo de archivo (CSV o XLSX), separador, hoja, fila de inicio, formato de fecha, separador decimal y columnas: fecha de pago, número de liquidación (referencia), número de cupón, lote (opcional), importe bruto del cupón, arancel, IVA del arancel, costo financiero, IVA del costo financiero, retención de IVA, retención de IIBB (con jurisdicción fija del formato), retención de Ganancias, percepción de IVA, percepción de IIBB y neto (todas opcionales salvo fecha, cupón y bruto).
- **Modelos precargados** PRISMA, FISERV y MERCADO_PAGO: estimación del archivo de cada procesadora, a verificar con un archivo real (se anota en §2 de pendientes).
- **Una fila por cupón.** Las filas se agrupan por fecha de pago + número de liquidación; cada grupo es una liquidación. Los descuentos de las filas se suman; el neto es la suma de la columna neto o, si no hay columna, bruto − descuentos.
- **Conciliación automática de cupones:** cada fila busca un cupón PENDIENTE de esa tarjeta con el mismo número (y el mismo lote si ambos lo tienen) e importe. Estados por fila: ENCONTRADO, NO_ENCONTRADO, IMPORTE_DISTINTO, YA_LIQUIDADO, REPETIDO (el mismo cupón en dos filas).
- **Vista previa** (`POST /api/tesoreria/liquidaciones-tarjeta/importar`, multipart: tarjetaId, archivo): grupos con sus filas, totales y si se puede liquidar (todas las filas ENCONTRADO y la referencia no fue importada antes para la tarjeta en una liquidación no anulada → YA_IMPORTADA).
- **Confirmar** (`.../importar/confirmar`, mismo archivo, y `referencias` elegidas): crea una liquidación por grupo con el servicio actual (mismas validaciones, asiento y movimiento bancario); el movimiento bancario queda para la conciliación bancaria como hoy. Cada grupo en su transacción; un grupo que falla informa el error y no frena a los demás.
- Permiso: `tesoreria.tarjetas` (el de liquidar); el formato se edita con `tesoreria.maestros.editar`.

## Fuera de alcance (siguientes entregas)
Contracargos, cuotas con tasa a cargo del comercio, tarjeta corporativa, API de las procesadoras.
