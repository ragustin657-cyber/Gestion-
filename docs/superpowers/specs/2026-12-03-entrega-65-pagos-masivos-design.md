# Entrega 65: pagos masivos y pago por archivo bancario

## Intención

Hoy cada orden de pago aprobada se paga una por una desde *Pagar*, eligiendo los medios. Cuando hay muchos proveedores para pagar por transferencia, el tesorero carga cada transferencia en el homebanking a mano y después registra cada pago en el sistema. Es doble carga y es fácil equivocarse en un CBU o en un importe.

Esta entrega (pendiente 25) permite juntar varias órdenes aprobadas en un **lote de pago**, generar el **archivo de transferencias** para subir al banco y, cuando el banco lo procesó, **confirmar el lote**: las que salieron quedan pagadas con su transferencia y su asiento, las que el banco rechazó vuelven a aprobadas.

No hay un banco definido: el formato del archivo es **configurable por cuenta bancaria**, y el sistema trae un formato genérico de ejemplo, no el de un banco real.

## Objetivos, no objetivos y antiobjetivos

- **Objetivos**
  - El proveedor tiene CBU y alias.
  - Formato de archivo de pagos configurable por cuenta bancaria propia.
  - Lote en dos pasos: generar (con archivo) y confirmar (pagadas y rechazadas).
  - El pago de cada orden del lote es el mismo que hoy hace *Pagar*: retenciones, certificados, aplicaciones, movimiento de tesorería y asiento.
- **No objetivos**
  - Formatos reales de bancos (Interbanking, Galicia, etc.): se configuran con la pantalla nueva cuando haya un banco elegido.
  - Leer el archivo de respuesta del banco: los rechazos se marcan a mano al confirmar.
  - Transferencias en dólares: el lote es solo para cuentas bancarias en pesos.
  - Pagar en el lote con otros medios (cheque, efectivo) o con más de un medio por orden.
  - Un asiento único por lote: cada orden tiene su asiento, como hoy.
- **Antiobjetivos**
  - Que una orden quede pagada en el sistema sin que el banco la haya pagado (por eso dos pasos).
  - Que una orden del lote se pueda pagar, modificar o anular por fuera del lote mientras el lote está pendiente.
  - Un archivo con un importe distinto del que después se registra como pagado.
  - Cambiar cómo funciona el pago individual de hoy.

## Enfoques

- **A (elegido por el usuario): lote en dos pasos.** Generar el archivo deja las órdenes *Enviadas al banco*; confirmar el lote las paga o las devuelve a *Aprobadas*. El pago se registra cuando ocurrió. Cuesta un estado más y una pantalla de confirmación.
- **B: lote en un paso.** Generar el archivo paga todas las órdenes. Descartado: la contabilidad se adelanta al banco y cada rechazo hay que anularlo a mano.
- **C: solo el archivo.** Descartado: se sigue cargando dos veces cada pago.

## Diseño

### 1. CBU y alias del proveedor

- `Tercero` suma `cbu` (22 dígitos) y `alias` (6 a 20 caracteres: letras, números, punto y guion), los dos opcionales.
- El CBU se valida con sus dos dígitos verificadores. Si no es válido, el error es 400 "El CBU no es válido".
- La ficha del tercero los muestra y los edita, en la sección de datos de pago.

### 2. Formato del archivo de pagos

- Un formato por cuenta bancaria propia (`FormatoPagoBanco`, único por `cuentaBancariaId`). Se configura en una pantalla nueva de Tesorería, *Formatos de archivo de pago*, con el permiso `tesoreria.maestros.editar` (el mismo de los formatos de extracto).
- **Datos generales:**
  - **tipo:** `ANCHO_FIJO` o `SEPARADO`;
  - **separador**, solo para `SEPARADO`: `;`, `,`, `|` o tabulador;
  - **extensión** del archivo: `txt` o `csv`;
  - el archivo sale en latin1 con CRLF, como los de impuestos.
- **Tres secciones:**
  - **cabecera:** cero o una línea;
  - **detalle:** una línea por orden; es obligatoria y tiene al menos un campo;
  - **pie:** cero o una línea.
- **Campos.** Cada sección es una lista ordenada de campos. Cada campo tiene:
  - **dato:** qué se escribe;
  - **tipo:** `NUM`, `TXT`, `IMPORTE`, `FECHA` o `FIJO`, los mismos del escritor de la E48 (`impuestos/formato/escritor.ts`);
  - **largo:** obligatorio en ancho fijo;
  - según el tipo: formato de fecha, decimales y separador decimal, o el valor fijo.
- **Datos disponibles:**
  - **En cabecera y pie:** CUIT de la empresa, razón social de la empresa, CBU de la cuenta de origen, número de la cuenta de origen, fecha de pago, número de lote, cantidad de registros de detalle, importe total, fecha de generación y texto fijo.
  - **En el detalle:** número de registro (1, 2, …), CUIT del proveedor, razón social del proveedor, CBU del proveedor, alias del proveedor, importe, número de la orden de pago, referencia, fecha de pago, email del proveedor y texto fijo.
  - **Referencia:** el número de la orden con su punto de venta, `0001-00000123`.
- **Ancho fijo** usa `linea()` del escritor tal como es:
  - un NUM o IMPORTE que no entra es un error que nombra el campo y el registro;
  - un TXT largo se recorta con advertencia.
- **Separado:**
  - los valores van unidos por el separador, sin relleno salvo que el campo tenga largo;
  - un TXT que contiene el separador lo reemplaza por espacio.
- **Formatos de fecha:** `AAAAMMDD`, `DD/MM/AAAA` y además `DDMMAAAA`.
- **Ejemplo genérico.** Un botón "Cargar ejemplo genérico" completa la pantalla con un formato de muestra que no es el de ningún banco: cabecera, una línea de detalle con CBU, CUIT, importe y referencia, y un pie con cantidad e importe total. Se puede ajustar antes de guardar.
- **Vista previa.** La pantalla muestra una vista previa con dos órdenes de ejemplo inventadas, para ver cómo queda el archivo antes de usarlo.

### 3. Lote de pago

**Estados.** El lote (`LotePago`) tiene número por empresa y pasa por *Generado* → *Confirmado*, o *Generado* → *Anulado*. La orden de pago suma el estado `ENVIADA_BANCO`, *Enviada al banco*.

**Generar.** Pantalla *Pagos masivos*, con el permiso `pago.ejecutar`, el mismo para generar, confirmar y anular:

1. Se elige la cuenta bancaria. Tiene que estar activa, en pesos y con formato de pago configurado.
2. Se elige la fecha de pago, que es la fecha en que el banco va a debitar.
3. Se marcan órdenes *Aprobadas*.
   - La lista muestra proveedor, CBU, total a cancelar, retenciones estimadas a la fecha de pago y neto a transferir.
   - Una orden cuyo proveedor no tiene CBU aparece deshabilitada, con el motivo "El proveedor no tiene CBU".
   - Las órdenes con anticipo o imputaciones en dólares entran igual; el neto se calcula en pesos.

**Al confirmar la generación,** en una transacción:

- se bloquean las órdenes;
- se verifica que sigan *Aprobadas* y con su versión;
- se calculan y guardan las retenciones a la fecha de pago, con la misma lógica que *Pagar*;
- cada orden entra al lote con su neto a transferir y con una copia del CBU, CUIT y razón social del proveedor;
- se arma el archivo; si el formato da error, no se genera nada y el error dice qué campo y qué orden;
- se guarda el archivo en el lote, con su contenido y nombre: `pagos-<número de lote>-<fecha>.<extensión>`;
- las órdenes pasan a *Enviada al banco*.

La respuesta trae el lote y las advertencias de recorte.

**Varias órdenes del mismo proveedor.** Pueden ir en el mismo lote. *(Decisión mía.)*

- Al generar, las órdenes se calculan una después de la otra, en orden de número.
- Para el acumulado de Ganancias del mes, una orden *Enviada al banco* cuenta como pagada en la fecha de pago del lote. Esa fecha queda guardada en `fechaPago`.
- Por eso la segunda orden del mismo proveedor ve a la primera, y un pago individual hecho después a ese proveedor también la ve. No hace falta bloquearlo.

**Mientras el lote está generado:**

- el archivo se puede volver a bajar, y sale idéntico;
- las órdenes del lote no se pueden pagar, modificar, rechazar ni anular individualmente. El error es "La orden está en el lote de pago N".

**Confirmar.** Se marca cada orden como **pagada** o **rechazada**, y la rechazada lleva un motivo. Todas vienen marcadas como pagadas. En una sola transacción:

- **Pagadas:** cada una se paga con la lógica de hoy de *Pagar*, con:
  - fecha de pago igual a la del lote;
  - un solo medio `TRANSFERENCIA` desde la cuenta del lote por el neto guardado;
  - referencia "Lote de pago N".

  Las retenciones **no se recalculan**: se usan las guardadas al generar, y en ese momento se numeran los certificados. Así lo registrado es exactamente lo que fue al banco. *(Decisión mía.)*
- **Rechazadas:** vuelven a *Aprobadas* y sus retenciones se recalculan a la fecha de la orden, como al aprobarla, con `totalRetenciones` y `netoPagar` incluidos, y sin fecha de pago. Quedan igual que cualquier orden aprobada. El motivo queda en el renglón del lote. *(Decisión mía.)*
- El lote pasa a *Confirmado*, con usuario y fecha.

**Anular el lote.** Solo un lote *Generado* se puede anular, con motivo y con el permiso `pago.ejecutar`. Todas sus órdenes vuelven a *Aprobadas*, con las retenciones recalculadas igual que las rechazadas. Es para cuando el archivo nunca se subió.

**Una vez confirmado,** el lote es solo consulta. Anular una orden ya pagada sigue el circuito de hoy: la orden se revierte y el lote queda como registro.

**Consulta.** Una lista de lotes con número, cuenta, fecha, cantidad, total y estado. El detalle de cada lote muestra sus órdenes con el resultado de cada una.

### 4. Pantallas

- **Tesorería → Formatos de archivo de pago:** elegir la cuenta, el tipo, el separador y la extensión, editar las tres secciones como tablas de campos, ver la vista previa, cargar el ejemplo y guardar.
- **Pagos → Pagos masivos:**
  - la lista de lotes;
  - *Nuevo lote*: cuenta, fecha y órdenes con su neto, con el total arriba;
  - el detalle del lote, con *Bajar archivo*, *Confirmar* y *Anular*.
  - La confirmación es una tabla con un interruptor de pagada o rechazada por orden y el motivo de las rechazadas.
- **Otros informes.** Una orden *Enviada al banco* sigue siendo un pago pendiente. *(Decisión mía.)*
  - El flujo de fondos y la consulta de pagos a realizar la cuentan como hoy cuentan las aprobadas, en la fecha de pago del lote.
  - También cuenta en lo comprometido de cada factura (`ESTADOS_ABIERTOS`).
- **Listado y detalle de órdenes:** el estado *Enviada al banco* con su color, el número de lote en el detalle, y sin los botones de *Pagar*, *Anular* ni *Modificar* mientras está en el lote.
- **Ficha del tercero:** CBU y alias.

### Bosquejo del nuevo lote

```
Nuevo lote de pago
Cuenta: [Banco X - 123/4 (ARS) ▾]   Fecha de pago: [05/12/2026]
☑ OP 0001-00000120  Proveedor A  CBU 0110…  Total 100.000,00  Ret. 2.000,00  Neto 98.000,00
☐ OP 0001-00000121  Proveedor B  (sin CBU)  — deshabilitada
Seleccionadas: 1 · Neto a transferir: $ 98.000,00          [Generar archivo]
```

## Restricciones

- Cada comportamiento lleva una prueba que falla primero: API con jest y supertest, web con vitest y un recorrido e2e con Playwright.
- Los mensajes van en castellano, con el estilo de los existentes.
- **Migración única:**
  - en `Tercero`, `cbu` y `alias`;
  - el valor `ENVIADA_BANCO` en `EstadoOP`;
  - `FormatoPagoBanco`, `LotePago` y `LotePagoOrden`.

  Se aplica a `gestion`, `gestion_test` y `gestion_mig`. Los modelos nuevos se registran en `modelos-empresa.ts`, y las tablas que se bloquean en `bloquear`.
- **Orden de bloqueo:** el lote, después las órdenes en orden de id, y después lo que ya bloquea `pagar`. Así se evitan los deadlocks vistos en la E63.

## Lo que queda al constructor

- **Pago del lote.** Cómo reutilizar el pago de una orden dentro de la transacción del lote. Por ejemplo, extraer de `PagoService.pagar` una función que reciba `tx`, sin cambiar el comportamiento de *Pagar*.
- **Formato:** cómo guardar los campos del formato (JSON validado con zod está bien) y cómo extender el escritor para el modo separado y la fecha `DDMMAAAA` sin romper los archivos de impuestos.
- **Ruta:** la ruta exacta de los endpoints, bajo `pagos/lotes` y `tesoreria/formatos-pago` o similar.
