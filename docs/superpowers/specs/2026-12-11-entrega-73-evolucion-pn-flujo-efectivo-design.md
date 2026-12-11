# Entrega 73 — Evolución del patrimonio neto y flujo de efectivo (diseño)

Pendiente 32 (primera parte). El sistema emite situación patrimonial y resultados; faltan los otros dos estados básicos que pide la RT 8/9: el estado de evolución del patrimonio neto (EEPN) y el estado de flujo de efectivo (EFE). Las notas y anexos quedan para la entrega 74 (el anexo de bienes de uso ya existe como planilla).

Ritmo acordado con el usuario: encadenar entregas sin pedir aprobación; las decisiones de diseño son mías y están marcadas *(Decisión mía)*.

## Objetivo

Que el contador obtenga del sistema, para un período dentro de un ejercicio, el EEPN y el EFE con los mismos números que la situación patrimonial y el estado de resultados, en pantalla y en PDF.

## No incluye

- Notas, anexos y memoria (E74).
- Comparativo con el ejercicio anterior y reexpresión de estos dos estados (los dos primeros estados ya lo tienen; estos lo heredan en otra entrega si hace falta).
- Método indirecto del EFE.
- Clasificación configurable de cuentas por actividad.

## EEPN — `GET /contabilidad/estados/evolucion-pn?desde&hasta[&formato=pdf]`

- El rango se resuelve con `ejercicioDelRango` (sin fechas: el ejercicio en curso). Ambas fechas deben caer en el mismo ejercicio.
- **Columnas:**
  - Una por cada cuenta imputable de tipo PATRIMONIO_NETO con saldo o movimiento.
  - Una columna virtual "Resultado del ejercicio", clave `RESULTADO`.
  - Una columna Total.
- **Base de saldos:** se excluyen los asientos CIERRE y REFUNDICION. El resultado queda siempre en la columna virtual, antes y después del cierre del ejercicio, y los números coinciden con la situación patrimonial *(Decisión mía)*.
- **Filas:**
  1. **"Saldos al inicio":**
     - Para cada cuenta de PN: movimientos del ejercicio con fecha anterior a `desde` o de tipo APERTURA.
     - Para la columna RESULTADO: el neto de resultados con fecha anterior a `desde`.
  2. **Una fila por cada asiento del período** (fecha entre desde y hasta, no APERTURA) que mueva cuentas de PN. La etiqueta es `dd/mm/aaaa - descripción (asiento N)` y el importe es haber − debe por cuenta. Así aparecen aportes, distribuciones, ajustes por inflación y desafectaciones *(Decisión mía: detalle por asiento en lugar de rubros fijos, porque el plan no clasifica los movimientos de PN)*.
  3. **"Resultado del período":** neto de resultados del rango, en la columna RESULTADO.
  4. **"Saldos al cierre":** suma de las filas anteriores, por columna.
- **Respuesta:** `{ ejercicio, desde, hasta, columnas: [{clave, codigo, nombre}], filas: [{concepto, importes: Record<clave,string>, total}], control }`.
  - `control` = total al cierre − (PN + resultado en curso de la situación patrimonial a `hasta`). Debe dar 0.
- El PDF usa la tabla apaisada existente: una columna Concepto, una por cuenta y el Total.

## EFE (método directo por contrapartida) — `GET /contabilidad/estados/flujo-efectivo?desde&hasta&rubroEfectivo[&formato=pdf]`

- **Efectivo:** las cuentas imputables de ACTIVO que descienden de `rubroEfectivo`. El default es `1.1.01` (Caja y bancos). Si el rubro no existe: 400 "Rubro de efectivo inexistente".
- **Efectivo al inicio:** saldo de esas cuentas con la misma base del EEPN (fecha anterior a `desde` o APERTURA; sin CIERRE ni REFUNDICION).
- **Por cada asiento del período** (excluidos APERTURA, CIERRE y REFUNDICION):
  1. Se calcula E = Σ(debe − haber) en cuentas de efectivo. Si E = 0, el asiento no genera flujo (por ejemplo, una transferencia entre cuentas de efectivo).
  2. Se toman las cuentas de contrapartida con neto de signo opuesto a E y se les reparte E en proporción a sus valores absolutos.
  3. Se redondea a 2 decimales; el resto del redondeo va a la contrapartida de mayor importe.
  - Ejemplo: un cobro de 1000 en efectivo con 50 de retención contra deudores por 1050 atribuye los 1000 a deudores *(Decisión mía)*.
- **Actividad de la contrapartida** *(Decisión mía, según la convención del plan modelo)*:
  - **Inversión:** ACTIVO que desciende de `1.2` (activo no corriente).
  - **Financiación:** PATRIMONIO_NETO, o PASIVO que desciende de `2.2` (pasivo no corriente).
  - **Operativas:** el resto (créditos, deudas corrientes, resultados, impuestos).
- **Filas de cada actividad:** se agrupan por el rubro de nivel 3 de la contrapartida (por ejemplo, `1.1.02 Créditos por ventas`). Si la cuenta tiene un nivel menor, se usa la cuenta misma. Se ordenan por código.
- **Respuesta:** `{ ejercicio, desde, hasta, rubroEfectivo, efectivoInicio, operativas:{total, filas:[{codigo,nombre,importe}]}, inversion, financiacion, variacion, efectivoCierre, control }`.
  - `control` = inicio + variación − cierre. Debe dar 0; si no da 0, la pantalla lo marca en rojo.
- El PDF tiene dos columnas, concepto e importe, igual que los estados existentes.

## Web

- En `EstadosPages.tsx`:
  - `EvolucionPnPage` (`/contabilidad/evolucion-pn`): filtros desde/hasta, tabla con columnas dinámicas, control y botón PDF.
  - `FlujoEfectivoPage` (`/contabilidad/flujo-efectivo`): filtros desde/hasta y rubro de efectivo, tres bloques por actividad, efectivo al inicio, variación, cierre, control y PDF.
- Se agregan dos entradas al menú de Contabilidad, después de "Estado de resultados". Permiso `plancuentas.ver`.

## Pruebas

- **API, escenario del spec de estados** (aporte de 1.000.000 a bancos, venta a crédito de 300.000, gasto pagado de 100.000):
  - **EEPN:**
    - El aporte aparece como fila.
    - El resultado del período es 200.000.
    - El cierre de 3.1.01 es 1.000.000 y el total 1.200.000, con control 0.
    - Después del cierre del ejercicio: mismos números. En el ejercicio nuevo, el inicio trae 3.1.01 y 3.2.02.
  - **EFE:**
    - Inicio 0.
    - Financiación +1.000.000 (3.1 Capital).
    - Operativas −100.000 (5.2.01).
    - Cierre 900.000, control 0.
  - **Cobro con retención:** la cobranza parcial de deudores en efectivo con retención atribuye todo el efectivo a 1.1.02.
  - **Errores y PDF:**
    - 400 por rubro inexistente.
    - 400 por rango que cruza ejercicios.
    - El PDF devuelve `application/pdf`.
- **Web:** render de ambas páginas con fetch stub; columnas dinámicas del EEPN y bloques del EFE.
- **E2E:** abrir ambas páginas desde la ruta y ver los títulos.
