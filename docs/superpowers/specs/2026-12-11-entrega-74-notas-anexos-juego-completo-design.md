# Entrega 74 — Notas, anexo de gastos y juego completo de estados contables (diseño)

Pendiente 32 (cierre). Después de la E73 el sistema emite los cuatro estados básicos. Para presentar estados contables (RT 8/9) faltan tres cosas:

- **Las notas:** texto del contador.
- **El anexo de gastos por función:** la planilla de bienes de uso ya existe y funciona como anexo.
- **Un documento único** con todo lo anterior.

Las decisiones de diseño son mías, según el ritmo acordado, y van marcadas *(Decisión mía)*.

## Objetivo

Que el contador cargue las notas de un ejercicio, obtenga el anexo de gastos clasificado por función y descargue un único PDF con el juego completo:

1. Situación patrimonial.
2. Resultados.
3. Evolución del patrimonio neto.
4. Flujo de efectivo.
5. Notas.
6. Anexo de bienes de uso.
7. Anexo de gastos.

## No incluye

- Memoria del directorio, informe del auditor y firma digital.
- Formato XBRL o el de la CNV/IGJ.
- Comparativos en el EEPN y en el EFE.
- Anexos de créditos y deudas por plazo, y de previsiones.

## 1. Notas — modelo `NotaContable`

- **Campos:**
  - id, empresaId, ejercicioId
  - orden Int, titulo, texto (hasta 20.000 caracteres)
  - creadoEn, actualizadoEn
  - índice (empresaId, ejercicioId, orden)
  - se agrega a MODELOS_DE_EMPRESA
- **Endpoints** en `/contabilidad/notas`:
  - `GET ?ejercicioId`: ordenadas por orden.
  - `POST {ejercicioId, titulo, texto}`: orden = último + 1.
  - `PUT /:id {titulo, texto}`.
  - `DELETE /:id`: renumera las siguientes.
  - `POST /:id/mover {direccion: 'ARRIBA'|'ABAJO'}`.
  - `POST /copiar {ejercicioId}`: copia las notas del ejercicio anterior. Devuelve 400 "El ejercicio ya tiene notas" o "El ejercicio anterior no tiene notas".
- **Permisos:** ver con `plancuentas.ver`; escribir con `contabilidad.cerrar` *(Decisión mía: el mismo permiso que los libros legales)*.
- **Ejercicio cerrado:** las notas se pueden editar igual *(Decisión mía: se redactan después del cierre)*.
- **Auditoría:** CREAR, MODIFICAR y ELIMINAR.

## 2. Anexo de gastos por función

- **Plan de cuentas:** `CuentaContable.funcionGasto` es un enum nullable `FuncionGasto` con los valores COSTO, ADMINISTRACION, COMERCIALIZACION y FINANCIACION.
  - Se edita en el ABM del plan de cuentas solo en cuentas RESULTADO_NEGATIVO.
  - Una cuenta nueva hereda la función del padre, igual que `ajusteImpositivo`.
- **Endpoint:** `GET /contabilidad/estados/anexo-gastos?desde&hasta[&formato=pdf]`. El rango se resuelve como en `resultados`, sin CIERRE ni REFUNDICION.
  - **Filas:** una por cuenta imputable RESULTADO_NEGATIVO con saldo (debe − haber), ordenadas por código.
  - **Columnas:** Costo, Administración, Comercialización, Financiación, Sin clasificar y Total. Cada importe va en la columna de la función de su cuenta.
  - **Totales por columna.** Aviso "Hay N cuentas de gastos sin función asignada" cuando hay cuentas sin clasificar.
  - **Control:** total del anexo = total de resultados negativos del estado de resultados.

## 3. Juego completo en un PDF

- **PDF de varias secciones:** se refactoriza `tablaPdf` en `documentoPdf(empresa, secciones)`. Cada sección (`{titulo, subtitulo, columnas, filas}` o `{titulo, subtitulo, parrafos}` para notas) empieza en una página nueva y repite su encabezado. `tablaPdf` pasa a ser `documentoPdf` con una sola sección.
- **Endpoint:** `GET /contabilidad/estados/completo?ejercicioId`. El default es el último ejercicio cerrado o el actual. Arma las secciones con los mismos datos de cada estado, al cierre del ejercicio:
  - Situación: fecha = hasta.
  - Resultados, EEPN, EFE y anexo de gastos: desde–hasta del ejercicio.
  - Notas.
  - Planilla de bienes de uso: `PlanillaService`, que se exporta desde BienesUsoModule.
  - Permiso `plancuentas.ver` *(Decisión mía: la planilla de bienes, que normalmente pide `bienes.ver`, va incluida porque es parte del juego)*.
- **Fila "Control":** cuando un control de la situación o del EEPN no da 0, el PDF lo muestra para que no salga un juego descuadrado sin aviso.

## Web

- **"Notas a los estados contables"** (`/contabilidad/notas`): selector de ejercicio, lista con mover arriba y abajo, modal de alta y edición (título y texto multilínea), eliminar con confirmación y botón "Copiar del ejercicio anterior".
- **"Anexo de gastos"** (`/contabilidad/anexo-gastos`): tabla, aviso y PDF.
- **"Juego completo (PDF)":** botón en la página de notas que descarga el PDF del ejercicio elegido.
- **Plan de cuentas:** campo "Función del gasto" en las cuentas de resultado negativo.
- **Menú:** "Notas y juego completo" y "Anexo de gastos".

## Pruebas

- **API:**
  - CRUD de notas: orden, mover, eliminar con renumeración, copiar y sus dos errores, permisos.
  - Anexo de gastos: dos cuentas clasificadas y una sin clasificar, con aviso, totales y control contra resultados.
  - Herencia de `funcionGasto` al crear una subcuenta.
  - El juego completo devuelve `application/pdf` y menciona las 7 secciones. Se verifica con pdf2json o buscando los títulos en el PDF sin comprimir, ya que en test `compress` es false.
- **Web:**
  - Página de notas: listar, mover y copiar.
  - Campo de función en `camposCuenta` solo para RESULTADO_NEGATIVO.
  - Tabla del anexo.
- **E2E:** crear una nota y verla en la lista; abrir el anexo de gastos.

## Estructura

Notas y juego completo viven en un módulo nuevo `EstadosCompletosModule` (`src/contabilidad/completo/`) que importa `ContabilidadModule` y usa `PlanillaService` (exportado por el módulo global de bienes de uso): así se evita la dependencia circular contabilidad ↔ bienes de uso *(Decisión mía)*.
