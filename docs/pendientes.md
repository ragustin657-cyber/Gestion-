# Todo lo que falta hacer

Relevamiento al 20/11/2026, después de mergear la entrega 35. Sale de cuatro fuentes:
- **Temas no construidos:** el diseño general del sistema y las secciones de alcance excluido, no objetivos y pendientes a verificar de todas las specs (`docs/superpowers/specs`).
- **Menores diferidos:** las 231 observaciones menores que las revisiones finales dejaron diferidas de la entrega 1 a la 35. Se cruzaron con lo que resolvieron las entregas de pulido (17, 22, 26, 29, 33 y 34).
- **Datos provisionales:** marcados así en el código.
- **Decisiones con costo:** las que las propias entregas registraron.

Antes de arrancar cada ítem conviene confirmarlo en el código. La clasificación de los menores como resueltos o pendientes se hizo comparando con las specs de los pulidos, no revisando el código uno por uno.

---

## 1. Temas nuevos que no están construidos

### 1.1 Impuestos (lo más cercano a lo que ya existe)

1. ~~**Posición mensual de IVA y datos para la DJ F.2002.**~~ Hecho en la entrega 37.
2. ~~**Ingresos Brutos por Convenio Multilateral.**~~ Hecho en la entrega 38.
   - Coeficientes anuales (CM05).
   - Base imponible e impuesto por jurisdicción de cada mes, para cargar en SIFERE (CM03).
3. ~~**Percepciones practicadas en las facturas de venta**~~ Hecho en la entrega 39.
4. ~~**Otras jurisdicciones de IIBB.**~~ Hecho en la entrega 48 (padrones con formato configurable, SIRCAR y SIRCREB). Quedan los aplicativos propios de cada provincia.
5. ~~**Prorrateo del crédito fiscal de IVA**~~ Hecho en la entrega 40.
6. ~~**Importaciones con despacho de aduana:**~~ Hecho en la entrega 41.
7. ~~**Notas de crédito de retenciones y anulaciones por lote en el SIRE.**~~ Hecho en la entrega 43.
8. ~~**F.2003 del SIRE:** Ganancias a beneficiarios del exterior.~~ Hecho en la entrega 43.
9. **Ganancias de sociedades y Bienes Personales (acciones y participaciones).** ~~DJ de Ganancias de sociedades y anticipos~~: hecho en la entrega 46 (papel de trabajo; la presentación sigue en ARCA). ~~Bienes Personales acciones y participaciones (responsable sustituto)~~: hecho en la entrega 47.
10. ~~**Ajuste por inflación impositivo** (Título VI de Ganancias).~~ Hecho en la entrega 45.
11. ~~**Amortización impositiva** de bienes de uso.~~ Hecho en la entrega 44.
12. **Presentación automática en los sitios de los organismos.** Hoy se generan los archivos y el usuario los sube. *Bloqueado:* hace falta un certificado digital y acceso a los servicios de presentación de ARCA para construirlo y probarlo.

### 1.2 Ventas y facturación

13. ~~**Factura de crédito electrónica MiPyME (FCE).**~~ Hecho en la entrega 50 (emisión, obligación del cliente, estado de las emitidas, aceptación y rechazo de las recibidas, control con «Mis Comprobantes»). Quedan la negociación y cesión, y informar la cancelación al registro.
14. ~~**Factura de exportación (E).**~~ Hecho en la entrega 58 (factura, nota de débito y de crédito E de bienes y servicios por WSFEX, con permisos de embarque e incoterm; puntos a validar en §2 ítem 24). Quedan otras monedas además de USD, reintegros y la consulta en línea de los parámetros de ARCA.
15. ~~**Facturación por lotes.**~~ Hecho en la entrega 55 (remitos pendientes de muchos clientes: vista previa, una factura por cliente y moneda, emisión y registro del lote). Queda la facturación recurrente (abonos).
16. ~~**Descuentos y bonificaciones** en la factura, por renglón y por cantidad.~~ Hecho en la entrega 51: % de bonificación por renglón (pedido y comprobante) y % de descuento general en el comprobante. Los descuentos por cantidad automáticos se hicieron en la entrega 56 (escalas por rubro, con excepción por artículo, que sugieren la bonificación). Quedan el tope por usuario, el descuento en importe fijo y el de pronto pago.
17. ~~**Listas de precios derivadas y precio calculado desde el costo.**~~ Hecho en la entrega 52 (base otra lista ± % o costo + margen, redondeo, precios fijos, margen por artículo, recálculo con vista previa). Los rubros de artículos con margen por rubro en cada lista desde el costo se hicieron en la entrega 56. Quedan el recálculo automático y el costo de los despachos de importación.
18. ~~**COT de ARBA** (código de operación de traslado para los remitos).~~ Hecho en la entrega 57 (datos del traslado, pedido por web service con la clave CIT, archivo de respaldo y carga manual; puntos a validar en §2 ítem 23). Quedan la hoja de ruta (varios remitos por pedido) y la modificación y anulación del COT en ARBA.
19. ~~**Remitos de devolución** con circuito propio.~~ Hecho en la entrega 54.
20. ~~**Reservas de stock.**~~ Hecho en la entrega 53 (reservado calculado desde los pedidos pendientes, avisos de disponible, columnas en Existencias y consulta de reservas; solo avisa).

### 1.3 Stock y producción

21. ~~**Lotes, números de serie y vencimientos.**~~ Hecho en las entregas 61 (motor, entradas, remito, factura de venta, salida manual y consultas) y 61b (transferencias, inventario y devoluciones).
22. ~~**Producción:** fórmulas y órdenes de producción.~~ Hecho en la entrega 63 (fórmulas con merma y costo de conversión, órdenes con terminación en partes, consumo real, lotes y trazabilidad hacia los insumos).
23. ~~**Costo por depósito.**~~ Hecho en la entrega 62 (costo promedio propio de cada depósito, activable en la configuración de stock).
24. ~~**Devolución física al proveedor ligada a la nota de crédito de compra.**~~ Hecho en la entrega 60 (remito R de devolución al proveedor con traslado y COT, nota de crédito desde devoluciones, cierre del pendiente y casilla *Devuelve mercadería*).

### 1.4 Compras, pagos y tesorería

25. ~~**Pagos masivos** y **pago por archivo bancario** (interbanking).~~ Hecho en la entrega 65: lote de órdenes aprobadas con archivo de transferencias de formato configurable por cuenta (ancho fijo o separado, ejemplo genérico), órdenes *Enviadas al banco* y confirmación con pagadas y rechazadas. Quedan los ítems 55 y 56.
26. **e-cheq y extractos por API bancaria.** Hoy los extractos se importan en CSV o XLSX.
27. ~~**Extractos en PDF** para la conciliación.~~ Hecho en la entrega 71: el formato del extracto acepta PDF con texto (renglones y columnas por posición, columnas vacías respetadas, títulos, saldo anterior y totales omitidos) y hay un modelo genérico. Quedan los PDF escaneados (OCR), los protegidos con contraseña y verificar el modelo con resúmenes reales de cada banco.
28. ~~**Conciliación de cajas**, y conciliación con conversión entre monedas.~~ Hecho en la entrega 70: el arqueo puede cerrar la caja hasta su fecha (detalle de billetes y monedas, saldo del sistema a esa fecha, detalle del período entre cierres, bloqueo de movimientos y anulaciones del período cerrado y reapertura del último cierre con motivo) y la diferencia de cambio de tesorería valúa las cuentas bancarias y cajas en moneda extranjera a la cotización del día con su asiento de ajuste (anulable). Quedan el PDF del cierre de caja y el cierre automático diario.
29. ~~**Fondos fijos con rendición formal.**~~ Hecho en la entrega 72: la caja se marca como fondo fijo con su monto; rendiciones con renglones de gasto (cuenta, proveedor, comprobante) que se presentan, se aprueban por otro usuario (asiento de gastos contra la caja y egreso) o se rechazan con motivo, reposición por transferencia interna y anulación; resumen por fondo con lo rendido a reponer y lo sin rendir. Quedan registrar los comprobantes del fondo como compras con IVA, adjuntar imágenes, elegir el responsable desde la pantalla y anular transferencias internas (hoy una rendición ya repuesta no se anula: se corrige con un asiento manual).
30. ~~**Aprobación multinivel** de órdenes de compra y de pago.~~ Hecho en la entrega 68: tramos por monto para OC y OP, cada uno con niveles de firma en orden por rol; firmas sucesivas desde bandejas «para mí», rechazo en cualquier nivel vuelve a borrador, y cada orden guarda su circuito. Quedan los avisos por correo a quien le toca firmar y la delegación por ausencia.
31. ~~**Validación de CAE de comprobantes de compra contra ARCA.**~~ Hecho en la entrega 69: código de autorización (CAE, CAEA o CAI) en la factura, nota de débito y de crédito de compra, constatación con el web service WSCDC al guardar (Verificado, Observado o Sin verificar, sin bloquear la carga), reintento y corrección desde el detalle, y filtro en la lista. Quedan la verificación masiva por período y confirmar con un certificado real las URLs y campos de WSCDC.

55. **Formatos reales de archivo de pagos** de cada banco (Interbanking, Galicia, Nación, etc.): se cargan con la pantalla de formatos cuando haya un banco elegido y su diseño de registro.
56. **Respuesta del banco a un lote de pagos:** leer el archivo de resultados para marcar pagadas y rechazadas automáticamente; también transferencias en dólares y un asiento único por lote.

### 1.5 Contabilidad y gestión

32. ~~**Estados contables completos.**~~ Hecho en las entregas 73 y 74: evolución del patrimonio neto, flujo de efectivo (método directo), notas por ejercicio, anexo de gastos por función (asignada en el plan de cuentas) y juego completo en un solo PDF junto con la planilla de bienes de uso. Quedan memoria, informe del auditor, comparativos del EEPN y el EFE, y anexos de créditos y deudas por plazo.
33. ~~**Consolidación de empresas.**~~ Hecho en la entrega 75: grupos con la empresa actual como controlante, balance consolidado por código de cuenta al 100 % con columnas por empresa, eliminación de saldos recíprocos por cuenta, avisos y control, verificando el acceso del usuario a cada empresa. Quedan interés minoritario, consolidación proporcional, empresas en otra moneda y eliminación de resultados no trascendidos.
34. ~~**Distribución automática de resultados.**~~ Hecho en la entrega 76: asistente con el resultado a distribuir, absorción de pérdidas acumuladas, reserva legal mínima (5 % con tope del 20 % del capital), destinos a reservas, dividendos y honorarios, asiento automático y anulación. Quedan retenciones sobre dividendos, el pago de los dividendos desde la distribución y el registro de acciones liberadas.
35. ~~**Presupuesto financiero y de cuentas patrimoniales**, en moneda de hoy, con circuito de aprobación y por artículo o cliente.~~ Hecho en las entregas 77 y 78: cuentas patrimoniales, balance presupuestado, presupuesto financiero de disponibilidades, circuito de aprobación con segregación, comparación en moneda de hoy y presupuesto de ventas por artículo o cliente contra lo facturado. Quedan cantidades y precios por artículo y estacionalidad en la carga web de ventas.
36. **Informes en dólares, envíos programados y tableros configurables.** Informes de gestión en dólares hechos en la entrega 79 (cotización de cada fecha para flujos y del corte para saldos); envíos programados por mail en la entrega 80 (Excel o PDF, diario, semanal o mensual, con los permisos de quien lo programó). Tableros configurables por usuario en la entrega 81 (componentes elegidos y ordenados, disponibilidades y saldo de una cuenta). **Hecho.**
37. **Escenarios en el flujo de fondos**, con impuestos y sueldos proyectados y la demora habitual de cada cliente. **Hecho en la entrega 82** (escenarios guardados con demora, ajustes, sueldos, IVA e IIBB y partidas recurrentes).
38. ~~**Bienes de uso:** revalúo técnico, bienes en moneda extranjera, componentes, mejoras que extienden la vida útil y centro de costo por bien~~ (centro de costo y componentes hechos en la entrega 83; mejoras en la 84; revalúo técnico en la 85, sin la desafectación del saldo por revalúo; moneda extranjera en la 86: moneda, importe y cotización de origen, tomados de la factura o cargados a mano).

### 1.6 Sueldos

39. ~~**Generación del VEP** del F.931.~~ Hecho en la entrega 87 hasta donde se puede sin ARCA: datos para el VEP (importes por código de impuesto 301/351/302/352/312/028, concepto y subconcepto 019, pagado y pendiente) en Cargas sociales, con copiar importes y Excel/PDF. Generar el VEP en ARCA queda bloqueado como el pendiente 12 (códigos de impuesto a verificar con ARCA).
40. ~~**Embargos y asignaciones familiares** pagadas por el empleador.~~ Embargos hechos en la entrega 88 (común y cuota alimentaria, tope del Decreto 484/87 sobre el salario mínimo vital y móvil, saldo, prioridad de alimentos, levantamiento). Asignaciones familiares pagadas por el empleador hechas en la entrega 89 (no son base de aportes, compensan la seguridad social en asiento, F.931 y VEP con saldo a favor, inembargables).
41. ~~**Reducciones de contribuciones** por regímenes promocionales.~~ Hecho en la entrega 90: reducción por empleado (régimen, porcentaje, vigencia) sobre las contribuciones de seguridad social, marca "corresponde reducción" en F.931 y Libro de Sueldos. Los porcentajes de cada régimen los carga el usuario.
42. ~~**Liquidación final:**~~ hecho: el descuento por falta de preaviso, el fallecimiento (art. 248) y la jubilación en la entrega 91; las indemnizaciones agravadas (art. 182, art. 245 bis) y los otros importes del egreso en la 92; el certificado de trabajo del art. 80 en la 93 (sin el formulario PS.6.2 de ANSES).
43. **Vacaciones:** calendario de feriados, cómputo en días hábiles y días adicionales por convenio hechos en la 94; las fraccionadas ya se cubren con varios períodos en el año. Licencias especiales (art. 158) y sin goce de haberes hechas en la 95. Solicitudes con aprobación hechas en la 96.
44. ~~**Liquidaciones quincenales, por día o por hora:**~~ hecho: categorías por jornal o por hora con días u horas trabajados (97) y primera quincena como anticipo que descuenta la mensual o la final (98).
45. ~~**Libro de Sueldos Digital:** registros 05 (eventuales) y 06 (observaciones), y el envío rectificativo `RE`.~~ hecho (99): asignaciones eventuales por empleado (registro 05 prorrateado), observaciones por recibo (registro 06) y descarga rectificativa `RE` por empleados.
46. **Ganancias de cuarta:**
   - ~~presentación informativa (tipo 3);~~ hecho (101): F.1359 informativo por empleados con montos acumulados al mes y certificados;
   - ~~rectificativas del F.1359~~ hecho (101): secuencia en anual, final, distracto e informativa; falta el envío por webservice;
   - ~~regímenes especiales~~ hecho (105): rubros exentos de Tierra del Fuego, petroleros de pozo y poder judicial; deducciones de Antártida y actores; marcas del registro 02; zona patagónica (+22 % del art. 30); jubilados en la 103;
   - ~~deducción del 10 % del alquiler;~~ hecho (100): tipo de deducción del F.572 con el alquiler pagado, 10 % sin tope en el cálculo, el F.1359 (05, campo 30) y el certificado;
   - ~~autorretención~~ hecho (106): impuesto autorretenido con VEP (RG 5683/25) cargado en el F.572, descontado en la mensual, la final y la anual (sin devolverlo el empleador) e informado en el F.1359 (08 campo 8) y el certificado;
   - ~~retribuciones no habituales separadas;~~ hecho (102): marca de concepto, prorrateo RG 4003 en la mensual sobre el 20 % y campo propio en el F.1359;
   - ~~beneficios del F.572 (sección 5)~~ hecho (103): deducción específica de jubilados, pensionados y retirados en el cálculo, la hoja y el F.1359;
   - ~~ajustes del F.572 (sección 6)~~ hecho (104): retroactivos de otros empleadores (gravado, exento y aportes) y reintegro de SGR en el cálculo, el F.1359 y el certificado.

### 1.7 Cobranzas, comisiones, tarjetas y correo

47. **Comisiones:**
   - ~~escalas por monto;~~ hecho (109): tramos por vendedor sobre las ventas del mes, porcentaje adicional del mayor tramo alcanzado;
   - ~~porcentaje por artículo o rubro;~~ hecho (107): porcentaje del artículo, si no del rubro, si no del vendedor, calculado al autorizar;
   - ~~comisión sobre lo facturado o sobre el margen~~ hecho: margen en la 107 (neto − costo promedio, con aviso si el artículo no tiene costo); facturado en la 108 (momento por vendedor, fijado al autorizar; las NC descuentan con el porcentaje efectivo de la factura);
   - ~~varios vendedores por factura;~~ hecho (110): principal y hasta 5 adicionales con su participación; cada renglón de comisión se reparte y cada vendedor se liquida por separado;
   - ~~objetivos de venta;~~ hecho (109): objetivo mensual por vendedor con premio fijo; el premio de un vendedor diferido queda pendiente;
   - ~~asiento contable propio.~~ hecho (111): devengamiento de las comisiones de externos (5.2.16 / 2.1.04.003) al confirmar, contraasiento al anular; las de empleados van por sueldos.
48. ~~**Cobranzas:** cobradores asignados por cliente, y bloqueo de ventas por deuda o por límite de crédito.~~ — hecho (112): maestro de cobradores, cobrador por cliente y filtro en la agenda; límite de crédito y días de mora por cliente controlados al emitir facturas y ND (incluye comprobantes en emisión), con permiso `venta.excederCredito` para excederlo (auditado).
49. ~~**Intereses:** tasas por cliente o por tramo, interés compuesto e intereses sobre cheques rechazados.~~ — hecho (113): tasa propia por cliente, tramos por días de mora, interés compuesto opcional (las ND de intereses impagas generan intereses) e intereses sobre cheques rechazados desde la fecha del rechazo (IVA 21 %, nota asociada a una factura común del cliente).
50. ~~**Tarjetas:**~~ — hecho (114 a 116):
   - ~~importar liquidaciones (Prisma, Fiserv, Mercado Pago);~~ hecho (114): formato del archivo por tarjeta con modelos por procesadora (a verificar con un archivo real), vista previa y creación de las liquidaciones;
   - ~~conciliación automática;~~ hecho (114): cada cupón del archivo se busca entre los pendientes por número, lote e importe;
   - ~~contracargos;~~ hecho (115): contracargo del cupón completo, el cliente vuelve a deberlo y, si estaba liquidado, débito en el banco; bloquea anular el cobro y la liquidación;
   - ~~cuotas con tasa a cargo del comercio;~~ hecho (115): planes de cuotas por tarjeta con tasa e IVA del costo financiero, propuesta en la liquidación manual y aviso en la importación;
   - ~~pagos con tarjeta corporativa.~~ hecho (116): maestro de tarjetas corporativas, medio de pago en la orden de pago (pasivo de la tarjeta, sin movimiento de tesorería) y pago del resumen desde el banco con cargos e IVA; anulaciones de OP y resumen.
51. ~~**Correo:** envíos programados, servicios de envío masivo, confirmación de lectura y mails con facturas o recibos.~~ hecho (117): facturas, notas y recibos por mail con PDF (individual y masivo hasta 50), PDF de recibo, plantillas por empresa, registro de correos enviados con error y lectura (acuse y píxel con URL pública), servicios SMTP predefinidos y pausa entre mails, envío programado de resúmenes de cuenta a clientes con saldo vencido.

### 1.8 Plataforma

52. ~~**Monedas además de ARS y USD.**~~ hecho (118): catálogo de monedas con código de ARCA, habilitación por empresa (ARS y USD siempre), cotización y conversión con la moneda de cada documento, listas de precios entre monedas vía pesos, saldos por moneda, orden de pago con una moneda extranjera, factura electrónica, QR y libro IVA con el código de cada moneda.
53. **App móvil.**
54. ~~**Selector de artículos con búsqueda.**~~ Hecho en la entrega 66: compras, ventas, remitos, listas de precios y producción buscan en el servidor y piden por id los artículos de los renglones. El de clientes y proveedores, en la entrega 67: todas las pantallas que eligen un tercero buscan en el servidor y piden por id los datos del elegido.

---

## 2. Datos provisionales o a verificar con los organismos

1. **SIRE:**
   - códigos de régimen de IVA (impuesto 216) y de SUSS (impuesto 353), que se cargan a mano porque no se pudo descargar la tabla de ARCA;
   - porcentajes y mínimos precargados;
   - qué regímenes de IVA exigen el campo CONDICIÓN.
2. **SiRADIG (F.572):**
   - etiquetas del XML;
   - códigos de tipo de deducción, de parentesco y de pagos a cuenta.

   Se verifican con un XML real.
3. **F.1359:** el signo de los importes negativos del registro 08. Se verifica con la primera presentación real.
4. **SICORE:**
   - posiciones 45 a 145 del formato de importación, que siguen el estándar de mercado y hay que verificar en el aplicativo;
   - códigos para sueldos (comprobante 7, régimen 160, documento 86).
5. **F.931:** el diseño contra el manual de ARCA. Quedó fuera de alcance en la entrega 22. El Libro de Sueldos Digital sí se verificó en la entrega 30.
6. **Ganancias:** topes y porcentajes del art. 85 y de la RG 4003, y las tablas semestrales. Se cargan en pantalla.
7. **Regímenes de Ganancias (RG 830), su escala y la configuración de IIBB precargados:** la pantalla ya pide verificarlos.
8. **Percepciones en ventas (entrega 39):**
   - diseño del lote de percepciones de ARBA (61 posiciones: CUIT con guiones, fecha, tipo y número de comprobante, base e importe con signo, tipo de operación), contra el instructivo de ARBA;
   - códigos de tributo de ARCA para el CAE (7 percepción de IIBB, 6 percepción de IVA), contra `FEParamGetTiposTributos`;
   - archivo de notas de crédito de e-ARCIBA (hoy se cargan a mano con el informe de percepciones practicadas);
   - lote del SIRE para las percepciones de IVA (hoy se cargan a mano con el informe) y el código de régimen de percepción de IVA.
9. **Prorrateo del crédito fiscal (entrega 40):** cómo se declara el prorrateo en el Libro IVA Digital (hoy el archivo lleva el IVA entero de cada compra y la generación avisa declarar el prorrateo global con el coeficiente).
10. **Despachos de importación (entrega 41):** en el Libro IVA Digital, si el importe total del despacho es lo liquidado o incluye la base, y si derechos y tasa van en «otros tributos»; y el diseño del archivo de alícuotas de importaciones (COMPRAS_IMPORTACIONES: despacho, base, alícuota, impuesto).
11. **SIRE completo (entrega 43):**
    - tabla de motivos de anulación del F.2005 (hoy se configura un código, por defecto 1);
    - códigos de régimen del impuesto 218 y de las tablas ALICUOTA_SIN_CDI y ALICUOTA_CON_CDI (se cargan a mano en cada régimen exterior);
    - tabla PAIS del SIRE (los códigos de país se cargan a mano en la ficha del proveedor);
    - cómo devuelve ARCA los números de certificado al procesar el lote (hoy se cargan a mano en *Retenciones practicadas*), y el formato del número de nota de crédito (hoy `00001-` + número de la orden de pago).
12. **Amortización impositiva (entrega 44):**
    - tope de costo de automóviles vigente (art. 88 inc. l; hoy 20.000 por defecto, configurable) y si la amortización no deducible reduce el costo computable en la venta;
    - criterio de año completo de alta para muebles y de trimestres para inmuebles, contra el decreto reglamentario vigente;
    - que el coeficiente de actualización sea el cociente de IPC del sistema (mes de cierre / mes de alta) y no la tabla de ARCA;
    - bienes de ejercicios iniciados antes de 2018: hoy sin actualización.
13. **Ajuste por inflación impositivo (entrega 45):**
    - lista de activos excluidos del art. 106 y si las previsiones van al pasivo (hoy se marcan a mano en el plan de cuentas; bienes de uso ya excluidos);
    - prueba de los 36 meses con el IPC del sistema (mes de cierre contra 36 meses antes, umbral 100 %);
    - momento del ajuste de los dividendos (hoy la fecha del asiento) y de las ventas de bienes excluidos (hoy el valor neto contable que sale del Mayor);
    - valuación impositiva de bienes de cambio y moneda extranjera: hoy partidas manuales.
14. **DJ de Ganancias de sociedades (entrega 46):**
    - escala del art. 73 vigente de cada año (se carga a mano; el botón copia la de 2021 de la ley 27.630);
    - anticipos de sociedades (RG 5211): 25 % y 8,33 %, base (impuesto menos retenciones, percepciones e impuesto sobre débitos y créditos) y vencimientos (5.º mes después del cierre para la DJ, desde el 6.º para los anticipos);
    - qué retenciones y percepciones se computan como pago a cuenta y en qué ejercicio (hoy por fecha de la retención y fecha contable de la compra);
    - escala en ejercicios irregulares (hoy no se prorratea y se avisa).
15. **Bienes Personales acciones y participaciones (entrega 47):**
    - alícuota vigente (hoy 0,5 %, configurable) y vencimiento (junio del año siguiente);
    - qué patrimonio neto se toma (hoy el total del estado de situación al cierre, con el ajuste por inflación contable si se hace) y los ajustes que pide la ley (ajuste manual);
    - sucesiones indivisas y socios del exterior con convenio de doble imposición;
    - contabilización del impuesto y del reintegro de los socios (hoy fuera de alcance).
16. **Otras jurisdicciones de IIBB (entrega 48):**
    - diseño del archivo SIRCAR (campos, separador, número de comprobante, signo de las notas de crédito) y lista de jurisdicciones adheridas;
    - códigos de régimen de SIRCAR de cada jurisdicción (se cargan a mano);
    - formato de la consulta de recaudaciones SIRCREB (hoy `periodo;jurisdiccion;importe[;cbu]`);
    - formatos de los padrones de cada provincia que use la empresa (se configuran por jurisdicción).
17. **Factura de crédito MiPyME (entrega 50):**
    - diseño del web service `wsfecred` (operaciones, campos, estados, motivos de rechazo) y sus URL de homologación y producción;
    - códigos de los opcionales de WSFEv1 (CBU 2101, transferencia 27, anulación 22) y si la FCE C y la FCE a exentos llevan los mismos datos;
    - plazo para aceptar o rechazar (hoy 30 días corridos, lo informa el registro) y quiénes pueden recibir FCE (hoy responsables inscriptos y exentos con CUIT);
    - qué notas de débito y crédito admite el registro después de la aceptación y cómo suman al importe a aceptar;
    - si se puede emitir FCE voluntariamente a un obligado por debajo del mínimo (hoy se permite);
    - en el ambiente SIMULADO la marca manual del cliente hace de registro (solo para probar).
23. **COT de ARBA (entrega 57):**
    - diseño de registro del archivo `TB_…txt` (orden y formato de cada campo de los registros 01 a 04, importe y cantidades con 2 decimales y punto, códigos de tipo de documento 80/96/99, sujeto generador `E`, campos de recorrido vacíos) contra el instructivo vigente;
    - tabla de unidades de medida (hoy 1 kg, 2 l, 3 m, 4 m², 5 m³, 6 t, 7 unidades, 8 pares, 9 docenas) y del nomenclador de productos;
    - formato del código único del remito (hoy `R` + punto de venta de 4 + número de 8) y de la respuesta XML del web service (`validacionesRemitos`, `TBError`);
    - URL de prueba y producción de `presentarRemitos.do` y si la clave CIT del usuario sirve para el web service;
    - si los remitos de devolución piden COT con la empresa como destinataria.
24. **Factura de exportación E (entrega 58):**
    - estructura SOAP de `FEXAuthorize`, `FEXGetLast_CMP`, `FEXGetLast_ID` y `FEXGetCMP`, URLs de homologación y producción de `wsfexv1` y códigos de error de token;
    - tablas de países (`Dst_cmp`), CUIT país, incoterms, idiomas y unidades de medida (hoy fijas en `@gestion/shared`; consultar `FEXGetPARAM_*`);
    - si `Permiso_existente` va vacío en servicios y formato del número de permiso (16 caracteres);
    - bonificación de los ítems (hoy importe) y si `Obs_comerciales`/`Obs` pueden ir vacíos;
    - QR de la factura E y tipo de documento del receptor del exterior;
    - en el ambiente SIMULADO el `Id` se lleva en memoria (se reinicia con la API).
25. **Devolución al proveedor (entrega 60):**
    - si el remito de devolución al proveedor debe compartir la serie R de los remitos de entrega (hoy tiene numeración propia por punto de venta, como la devolución de la entrega 54);
    - la cuenta *Mercadería a acreditar por proveedores* (1.1.04.002) se agrega al plan de ejemplo: las empresas existentes la crean y configuran a mano.
26. **Monedas (entrega 118):** códigos de moneda de ARCA del catálogo (060 euro, 012 real, 011 peso uruguayo, 033 peso chileno, 029 guaraní, 031 boliviano, 010 peso mexicano, 018 dólar canadiense, 021 libra, 009 franco suizo, 019 yen, 064 yuan) a verificar con `FEParamGetTiposMonedas`.

---

### Menores de las entregas 38 a 41 que siguen pendientes (después del pulido de la entrega 42)
- Cadena de borradores de más de 24 meses (IVA e IIBB) y costo del borrador del último mes con prorrateo (rendimiento).
- Meses de IVA cerrados antes de la entrega 38 sin el IVA de tarjetas (ajuste manual).
- Saldo inicial de IIBB al mover el año de inicio: sin aviso.
- Alícuota de percepción con 4 decimales y ARCA con 2.
- Migraciones que reusan una cuenta existente con el mismo código (5.2.14, 5.1.02, etc.).
- Letra C en el coeficiente de prorrateo.
- Fecha contable del despacho distinta de la oficialización; volver a cargar un despacho anulado con el mismo número.
- Pruebas e2e del ajuste julio–junio y del no computable negativo (cubiertas por pruebas unitarias).

## 3. Observaciones menores pendientes (31 de las 241)

Son observaciones menores de las revisiones finales que todavía no resolvió ningún pulido. Están agrupadas por módulo.

### 3.1 Sueldos
- Entrega 126: un recibo de más de unos 61 renglones desborda también su hoja propia (habría que paginar la tabla).
- Al volver a descargar una liquidación vieja, la fecha de inicio puede tomar la de un reingreso posterior.
- Mover un período de vacaciones entre meses bloquea en dos tandas: hay un posible bloqueo mutuo con una edición inversa (un 500 y reintento).

### 3.2 Ganancias y retenciones
- Retenciones de IVA y SUSS: una factura pagada en dos órdenes puede retener 0,01 más que pagada entera (decisión E176: la retención se calcula por pago, como pide la norma).

### 3.3 Contabilidad, ajuste por inflación y bienes de uso
- Libro IVA:
  - las filas en dólares pueden diferir en centavos del total en pesos;
  - las facturas anuladas desaparecen de su período original;
  - una factura en dólares con dos alícuotas puede diferir en 0,01 entre el libro y el mayor, y dar un aviso falso.
- Un índice único parcial podría borrarse en una migración futura generada automáticamente.
- Migraciones que asocian cuentas por código sin verificar el nombre:
  - RECPAM y resultados no asignados;
  - cuentas hijas bajo un 2.1.03 existente;
  - 1.1.05 marcada como no monetaria;
  - costo de mercaderías vendidas asociado a 5.1.01;
  - subcuentas colgadas de una 1.2.02 preexistente con otro uso;
  - la migración no agrega 150 y 151 a empresas que ya usan esos códigos, y no avisa.
- La prueba de numeración simula el talonario en vez de correr la migración.
- Redondeo:
  - la reexpresión redondea por renglón antes de sumar;
  - los totales del comparativo reexpresado se redondean aparte de las filas.
- Las rutas web de índices y de ajuste por inflación son distintas de las de la spec.
- La huella del Libro IVA Digital toma los bytes del ZIP: una actualización de la biblioteca podría marcar como cambiadas presentaciones viejas.
- El asiento de diferencia de cambio de la aplicación automática de una nota de crédito usa la fecha de la nota, no la corrida cuando su mes se cerró durante la emisión.
- Un ajuste complementario del año N con ajustes en N+1 no se puede anular sin anular antes los de N+1.

- Entrega 127: la moneda del comprobante aplicado en el recibo podría salir del movimiento de cuenta corriente (decisión E179: el recibo solo aplica comprobantes de venta, con la misma moneda que su movimiento).
- Entrega 123: la cuenta raíz toma «monetaria» según el código, sin elegirla.

### 3.4 Compras, pagos, tesorería y conciliación
- Una transferencia recibida no se puede anular sin anular el ingreso completo.
- El arrastre de proveedores al cambiar el código de un régimen de Ganancias sin retenciones no se audita por tercero.
- Los usuarios de una sucursal pueden acreditar transferencias recibidas de su sucursal.
- El selector de endoso del pago de una orden lista todos los cheques en cartera visibles.
- Entrega 125: la fecha del endoso para el rechazo podría salir del historial del cheque en vez de la orden de pago; la migración de vínculos reabre líneas huérfanas aunque su conciliación esté cerrada (datos ya inconsistentes).
- La e2e de intereses:
  - no cambia la tasa desde la pantalla;
  - no destilda a otros clientes en una base reutilizada;
  - si falla, saltea el grupo general.
- WSAA: «ya posee un TA válido» bloquea los logins hasta que vence el ticket viejo, tras una respuesta perdida o una recarga de certificado (limitación de ARCA; el mensaje lo explica).

### 3.5 Ventas, stock y precios
- Intereses:
  - el cálculo lee todos los renglones de intereses con nota;
  - recorre toda la historia de facturas en cada consulta;
  - en meses viejos la lista de «posteriores» puede ser grande.
- Faltan dos pruebas de revisión que arman el caso con atajos (saldo cargado por base de datos, un cobro aplicado dos veces).

- **Menores de las entregas 54 a 58 que quedaron fuera del pulido de la entrega 59:**
  - concurrencia: el `Id` de WSFEX entre dos emisiones E simultáneas (1520);
  - acreditación de devoluciones sin comparar con lo pendiente al autorizar; el payload de la devolución se arma quitando claves auxiliares;
  - la recuperación de una E compara con el CUIT país actual del cliente (guardar el enviado);
  - un timeout del COT puede haber otorgado el COT en ARBA y el reintento duplicarlo;
  - el PDF del pedido con letra E muestra los totales con IVA; consultas repetidas de escalas en el lote; sin CHECK de un dueño por escala.

### 3.6 Gestión: presupuesto, informes y flujo
- La regularización de una devolución por remito sobre stock negativo no entra al costo de la nota de crédito en el informe (una salida por remito no genera regularización: revisión E171).
- `saldosAFecha` recorre todas las aplicaciones y movimientos sin filtrar: puede volverse lento con mucho historial.

### 3.7 Seguridad, validaciones y web común
- Al agregar un email ya existente se muestra el nombre de ese usuario aunque sea de otra empresa.
- La extensión multiempresa no cubre las escrituras anidadas.
- Un rechazo puede descontarse un mes antes que el cobro aplicado después: se compensa solo.

### 3.8 Menores de las entregas 107 a 118 (comisiones, cobranzas, intereses, tarjetas, correo y monedas)
- Comisiones y vendedores:
  - la nota de débito toma la base actual del vendedor y el porcentaje heredado; redondeo de `comisionImporte` en moneda extranjera (hasta ~0,005 × cotización);
  - redondeo de tramos antes de validar; objetivo editable en meses ya liquidados y sin bloqueo contra confirmar; la consulta de meses anteriores lista premios no liquidables;
- Entrega 147: una caja con días ya negativos por datos anteriores rechaza egresos con fecha previa hasta cargar un ingreso (decisión: es lo correcto con esos datos).
- Entrega 151: la propuesta de costo financiero da 404 también a usuarios sin alcance que mandan un cupón inexistente (decisión).
- Entrega 152: el Libro Diario en pantalla (paginado) sigue aceptando consultas sin período; los saldos por moneda de la cuenta corriente siguen siendo los de los comprobantes del período.
- Entrega 153: la sincronización de roles de la demo vuelve a agregar un permiso que el administrador de la demo haya quitado a mano (solo en la empresa demo); la cuenta corriente sigue cargando toda la historia del proveedor.
- Entrega 159: un F.572 importado sin número antes de la E159 sigue diciendo «presentación N» (decisión E178: no queda dato para saberlo).
- Entrega 179: quien espera el bloqueo de una liquidación retiene su conexión hasta 60 s (con un pool chico y muchas consultas del mismo borrador, otras operaciones pueden quedarse sin conexión; faltaría un lock_timeout en la base); la prueba no cubre dos consultas del mismo borrador esperando ni cerrar/reabrir.
- Entrega 178: la prueba de la carrera entre reabrir el ejercicio y cerrar enero puede no afirmar nada si en sus 4 vueltas siempre gana la reapertura; el atajo del COT a la cotización de hoy supone una sola lista (una moneda) por cliente.
- Entrega 170: en el informe de ventas, una parte facturada por encima de lo remitido toma costo 0 (decisión E177: no salió mercadería); el centavo del redondeo puede pasar de parte si después se autoriza una factura con fecha anterior.
- Entrega 169: con un depósito de cantidad negativa y valor positivo (datos inconsistentes), el resto de una baja de costo puede dejar negativo el último depósito; con importes negativos, el reparto por cantidad puede dar una última parte apenas positiva.
- Entrega 168: un reabrir justo después de leer «cerrada» vuelve a la lectura sin bloqueo; lecturas extra de la liquidación; la prueba detecta el bloqueo de forma genérica.
- Entrega 167: en algunas pruebas de bloqueo los caminos de error dejan pedidos o rechazos sueltos.

---

## 4. Ya resueltos (210 de los 241 menores)

Las entregas de pulido resolvieron:
- **E17:** bienes de uso, presupuestos, saldos a una fecha, flujo semanal y tablero.
- **E22:** sueldos: neto negativo, ausencias, bloqueos, copias al cerrar, conceptos de Comercio y web de novedades y vacaciones.
- **E26:** tarjetas, comisiones y cobranzas.
- **E29:** comisiones, cupones, intereses, correo y fechas.
- **E33 y E34:** Ganancias.
- **E133:** la modificación del presupuesto actualiza la fecha una sola vez, pruebas del mensaje de vendedor inactivo en la ficha del cliente y en el pedido, un vendedor adicional sin participación pide la participación, la leyenda del vendedor heredado va en el campo del comprobante asociado, y el fixture de Ganancias con el formato nuevo.
- **E134:** año y mes por defecto en hora argentina (IVA, IIBB, recaudaciones, Bienes Personales, ajuste por inflación, Ganancias), prueba de `hoy()` independiente de la zona de la máquina, campos FIJO con acentos compuestos, «desde» y «hasta» de la auditoría por día argentino (fecha inexistente es 400) y participación 0 de un vendedor adicional rechazada en la pantalla.
- **E135:** importes entre comillas de un CSV con coma en formato argentino ("1,234" ambiguo se rechaza), 400 de intereses en castellano con la ruta del campo, moneda sin código de ARCA es 400, el vendedor sale del pedido del primer renglón y la web propone el mismo, auditoría con espacio en vez de «T» y mensaje de participación negativa.
- **E136:** importes en formato argentino en un solo módulo («-$ x» para negativos, también en las restas de la hoja de Ganancias), el 400 dice «vendedor del pedido» cuando corresponde, la web no propone un vendedor inactivo (salvo con adicionales cargados), un «;» entre comillas no cambia el separador del CSV, la lista de FCE recibidas muestra la moneda real y una prueba fija que el catálogo de monedas coincide con los códigos de ARCA.
- **E137:** redondeo simétrico de importes, nada de «-0,00» ni «-$ 0,00», todos los PDF y avisos con «-$ x» para negativos (incluida la orden de pago) y una prueba que lo controla, null como 0, y la prueba del catálogo de monedas en los dos sentidos.
- **E138:** la comisión propia se ve en las tablas de artículos y rubros (y está tipada en la API), pruebas de la pausa del correo masivo y del aislamiento de la configuración entre empresas, y el redondeo a centavos compartido entre la API y la web.
- **E139:** el informe de conciliación separa los movimientos del banco pendientes en créditos y débitos, con importes sin signo y el sentido en el título; la prueba de aislamiento del correo verifica la clave cifrada; prueba web de la leyenda del vendedor en «Comprobante asociado»; la hoja de Ganancias sin envoltorio.
- **E140:** una factura en otra moneda que la orden de compra compara el precio en la moneda de la factura (vía pesos) y la web muestra el precio de la OC con su moneda y lo convierte al agregarlo.
- **E141:** pruebas de anulación de una OP con su transferencia conciliada (conciliación abierta: se desvincula; período cerrado: 400), del re-endoso de un cheque antes del rechazo (vale el endoso de la OP vigente, aunque el anulado sea posterior) y del rechazo de un cheque en tránsito (400).
- **E142:** una línea del banco en 0 no figura en el informe de conciliación y el cuadre se prueba contra el saldo según libros; el saldo inicial de vacaciones concurrente exige 200 y una sola fila; los precios traídos de una OC se recalculan al cambiar la moneda o la cotización de la factura (un precio editado no se pisa y la etiqueta lo advierte).
- **E143:** se serializan las altas de conciliación y las importaciones de una misma cuenta, deshacer una importación contra una vinculación, y anular o cerrar una OC contra una recepción; la factura de proveedor acepta cotización e importes con coma decimal y avisa cuando falta la cotización.
- **E144:** se serializan los borradores de NC contra la misma factura (no superan juntos el saldo), los guardados de escalas y de márgenes por rubro, y el cierre o la reapertura de una conciliación contra el alta, la importación y el deshacer; sin cotización, el precio convertido vuelve al de la orden.
- **E145:** la anulación de resúmenes de tarjeta corporativa y de liquidaciones de tarjeta se serializa con la conciliación de su movimiento; la aplicación automática de una NC recalcula con saldos releídos bajo bloqueo (un cobro simultáneo ya no revierte la autorización); el bloqueo de la factura asociada pasa al principio del guardado de la NC y se prueba la concurrencia de escalas de artículo.
- **E146:** dos órdenes de pago sobre el mismo comprobante se serializan (orden de bloqueo como el pago: orden → proveedor → cuenta corriente); una caja con traslados en tránsito no cambia de moneda ni de sucursal, el cambio bloquea la caja y los traslados, ingresos y movimientos releen su moneda con la caja bloqueada; pruebas de escalas de artículo inexistente y de NC con asociado inexistente.
- **E147:** el control de sobregiro de caja mira el menor saldo desde la fecha del movimiento en adelante (movimientos de caja, rendiciones, transferencias internas, depósitos, traslados, pagos de OP y de sueldos, y anulación de ingresos).
- **E148:** los períodos de conciliación de una cuenta no dejan huecos: el nuevo empieza el día siguiente de la última cerrada, y la web lo propone.
- **E149:** diferidos de E147 y E148: índice de movimientos por caja y fecha; pruebas de pago de OP, sueldos y rendición con fecha anterior; el período de conciliación anterior a la última cerrada recibe el mensaje con la fecha que corresponde; «Nueva conciliación» deshabilitado mientras carga la lista o con una abierta.
- **E132:** avisos de Ganancias con importes en formato argentino, la orden de pago en un lote lo dice también al modificarla, la pantalla de la orden se recarga cuando ya no es editable, la lista de pendientes usa la misma regla de lo libre que el control, y la nota de crédito o débito avisa que toma el vendedor del comprobante asociado.
- **E150:** diferidos de E143, E146 y E149: una orden de pago (o un lote) no se paga con fecha anterior a la de la orden; el mensaje de la caja nombra moneda y sucursal a la vez; la grilla de compras lee «1.050,5» y, al salir de un precio escrito, «1.050» como mil cincuenta; aviso de conciliación abierta; prueba de rendición aprobada tras corregir la fecha.
- **E151:** la propuesta de costo financiero de tarjetas respeta el alcance de sucursal; pruebas de liquidación con cupones de dos sucursales; «Enviar ahora» se rechaza mientras el programador manda los resúmenes; el aviso del correo caído lista a los clientes no intentados; la referencia de conciliación de una OP mixta sale del medio que movió el banco (y se quitó un pendiente ya resuelto en E145).
- **E152:** el Libro Diario exportado y el libro IVA compras exigen «desde» y «hasta» en orden; la cuenta corriente de proveedores con «desde» trae saldo inicial (con fila en la web) e incluye los pagos del período de documentos anteriores; el botón Excel/PDF de las consultas contables muestra el error del servidor; se quitaron dos pendientes ya resueltos (superadmin en la web, `updateManyAndReturn`).
- **E153:** la demo ya creada recibe los permisos nuevos de sus roles al volver a sembrar (p. ej. `intereses.liquidar` para Facturación); en la cuenta corriente las órdenes de pago no se ofrecen para abrir sin `op.ver`; los libros IVA de Impuestos muestran el error al exportar; menores de E152 (período en orden en la cuenta corriente, pagos de documentos posteriores a «hasta», formato inválido del Diario, una sola validación de período); se quitó el pendiente del tiempo del login (resuelto en E36).
- **E154:** el XML del F.572 avisa las cargas de familia con parentesco sin equivalente o meses inválidos y los períodos sin mes válido que descarta; una presentación anterior a la ya cargada se omite aunque se confirme.
- **E155:** el cálculo de Ganancias abierto en la liquidación se cierra al pasar a otra liquidación con el mismo empleado; menores de E154 (un F.572 sin número de presentación no se omite por orden, avisos «sin nombre»/«sin CUIT», prueba de reimportar el mismo número sobre una corrección).
- **E156:** un F.572 sin número de presentación no borra el número cargado (sigue protegiendo el orden) y se informa «sin número»; un período de deducción con «hasta» 0 o no numérico se descarta con aviso; prueba del archivo sin número contra una importada sin corregir.
- **E157:** el error de exportar del Diario y de los libros IVA desaparece al cambiar el período; la conciliación bancaria explica por qué no deja crear una nueva si la lista no carga; el cálculo de Ganancias ya no parpadea al cambiar de liquidación; un comparativo con «desde» 29/02 empieza el 01/03 del año anterior; el F.572 rechaza números como «12abc» o «3.5» y presentaciones negativas; el seed informa los roles que actualizó; se quitaron dos pendientes ya resueltos (PDF del presupuesto y numeración de la anulación del ajuste, con prueba nueva).
- **E158:** los renglones de devolución al proveedor de la nota de crédito se reconvierten al cambiar la moneda o la cotización (sin pisar un precio editado); la cotización escrita con punto de miles muestra el valor leído; el formato de liquidación de tarjetas ya no pisa lo editado cuando los modelos llegan tarde; pruebas de la fila «Anticipo» sin `op.ver`, de Ganancias en cero (sin renglón y hoja en cero), de la empresa administrada solo por superadmin y de la reactivación de un usuario; la e2e de Ganancias ya no falla a fin de diciembre (el pago de la final caía en el año siguiente).
- **E179:** las transacciones de liquidaciones de sueldos (y las de egresos, licencias, vacaciones, solicitudes, pagos de sueldos y anulación de comisiones, que esperan su bloqueo) toleran cálculos y esperas largas (60 s): dos consultas del mismo borrador o varios «Calcular» en cola ya no vencen a los 5 s; decisión sobre la moneda de lo aplicado en el PDF del recibo (E127).
- **E178:** el precio convertido de compras se escribe desde el entero exacto (sin perder dígitos grandes); la cotización mal escrita marca el campo en pedido y comprobante de venta; el COT sin cotización a la fecha del remito ya no la busca en cada renglón; la prueba intermitente de la carrera entre reabrir el ejercicio y cerrar enero controla lo que importa; regresión del ingreso contra el cambio de sucursal (E146, ya resuelto); decisión sobre el F.572 viejo sin número (E159).
- **E177:** un solo aviso por motivo del precio sugerido; con la cotización mal escrita la web no pide el precio; el precio convertido de compras se redondea desde el texto (empates con precios grandes); el COT de un remito sin pedido anterior a la primera cotización usa la de hoy en vez de declarar 0.
- **E176:** el importe del COT de un remito sin pedido convierte con la cotización de la fecha del remito; la web avisa por qué el precio sugerido queda vacío; el precio convertido de compras se redondea en la web con aritmética exacta, como la API; la cantidad de los lotes de compras rechaza el infinito; pruebas del comprobante en pesos con lista en USD a una fecha y de la fecha inválida.
- **E175:** el precio sugerido convierte con la cotización de la fecha del comprobante (la web y la facturación por lotes mandan la fecha; antes la moneda de la lista tomaba la de hoy); `formatoMoneda` con 2 decimales queda así porque todos los importes se guardan con 2 decimales en toda moneda; cantidad y precio infinitos se rechazan al validar; pruebas del cupón «000» y del aviso con planes y cupón de 1 cuota; las pruebas del relleno de marcas limpian solo su liquidación.
- **E174:** la cantidad y el precio de los renglones de compras (y la cantidad de sus lotes) se redondean a 4 decimales antes del importe y del control de 3 vías (también los que manda un cliente de la API); al importar una liquidación de tarjeta sin planes de cuotas no se avisa un costo financiero distinto, la tarjeta se lee una vez y los cupones se buscan en la base por número; pruebas de que reabrir deja los recibos sin marcas de Ganancias y de que el relleno no toca borradores.
- **E173:** los recibos cerrados antes de la E172 reciben las marcas de Ganancias del concepto (migración); las asignaciones familiares del F.931, el Libro de Sueldos y la contabilización usan la clase y el rubro copiados al cerrar; la copia al cerrar es una sola sentencia; el precio de la OC convertido se compara con 4 decimales, como lo sugiere la web.
- **E172:** las marcas de Ganancias (exento, rubro, no habitual) quedan fijas en los recibos al cerrar la liquidación; el aviso de final cerrada en la anual mira cualquier final posterior y no avisa si el saldo ya se aplicó entero en recibos cerrados; la prueba del índice de E171 busca el nombre exacto; la del grupo mixto de intereses depende del orden por fecha.
- **E171:** índice por `remitoRenglonId` en los renglones de venta (informe de ventas y lotes); la prueba del costo de remito en partes cubre una parte anterior al período.
- **E170:** el costo de un remito facturado en partes en el informe de ventas toma la diferencia acumulada (las partes suman exacto la salida); `descuenta: null` vale como no; se sacan dos pendientes ya resueltos (recepción facturada en partes, prueba 9 de pulido2; importes de la factura B, `importesConIva`).
- **E169:** el parámetro «descuenta» de vacaciones solo acepta verdadero o falso, el código ARCA por defecto lo lee como el cálculo, y una migración normaliza los valores guardados (y el código 110000 que se había tomado de ellos); con costo por depósito, una baja de costo ya no deja ningún depósito con valor negativo (el excedente pasa a los otros); comentario de `estadoBorrador` corregido.
- **E168:** la consulta de un borrador de sueldos se recalcula y se lee entera con la liquidación bloqueada (un cierre que llega mientras tanto espera); el ambiente del ticket de ARCA queda tipado; la prueba del ticket borra su empresa al terminar.
- **E167:** la consulta de una liquidación en borrador que esperó el bloqueo responde lo que encontró al conseguirlo (cerrada si se cerró mientras tanto, 404 «Liquidación inexistente» si se borró), prueba de guardados simultáneos del ticket de ARCA con el cliente de la app (ya era seguro), y pruebas de bloqueo que esperan a todos sus titulares y no dejan rechazos sin manejar.
- **E166:** carrera «anular OP / pagar resumen» en dos pruebas determinísticas (una por orden), contracargo de un cupón liquidado en mes cerrado, recibo de ventas aplicado al contracargo, PDF en euros leído con el intérprete de PDF de la app, y pruebas de concurrencia que no quedan colgadas ni dejan pedidos vivos si fallan.
- **E165:** las esperas por bloqueo de las pruebas cuentan solo las sesiones detrás del bloqueo de la prueba (helper con prueba propia), los dos «Calcular» de la anual quedan en cola en forma determinística, la prueba de cálculo acotado verifica la consulta, y minors de E163 y E164 (cotización propia de la OC, fecha contable distinta, grupo mixto con dos vencidas, prueba web «sin precio» tras leer la respuesta, título de la prueba 409).
- **E164:** e2e del informe de conciliación con líneas del banco pendientes (débitos y créditos sin signo, Excel incluido), OC en dólares facturada en pesos, factura en dólares por recepción y con cotización de la tabla, saldo inicial de vacaciones con espera determinística del bloqueo, moneda de la caja releída bajo bloqueo y 409 de cambio de moneda, pool de conexiones fijo en las pruebas.
- **E163:** pruebas de intereses de cheques rechazados (pagos parciales antes y después del cierre, cliente sin intereses, grupo sin factura para asociar, grupo mixto), mensajes del perdedor y estado final al anular tarjetas mientras se concilia, espera por bloqueo en vez de fija en la prueba de la NC, y pruebas web del precio sugerido en el pedido.
- **E162:** pruebas del control de crédito (anticipo suelto como saldo a favor, deuda y comprobante en dólares en pesos, nota de débito común, reintento sin nuevo control), del contracargo (mes cerrado, recibo posterior aplicado al débito), de anular la OP y pagar el resumen en paralelo, de la referencia de conciliación con cheque diferido y transferencia, y de retenciones de IVA y SUSS de una factura en dólares pagada a otra cotización.
- **E161:** pruebas reforzadas de la anulación de órdenes de pago y cheques (versión de la OP en período cerrado, rechazo el mismo día del endoso, línea del extracto por cuenta, cheque en tránsito sin cuenta corriente), verificación rompiendo el código de las pruebas de reabrir la anual y del SIRE regenerado (la doble condición del distracto es redundante por construcción: una fila por empleado y anual), y pruebas del PDF y el QR de una factura en euros y de aplicar un cobro con el euro deshabilitado.
- **E160:** con dos descargas superpuestas del Diario, el Mayor, el balance de sumas y saldos o los libros IVA solo cuenta la última (el error de una anterior no se muestra), y pruebas del distracto sin aviso en la anual, de reabrir y volver a cerrar la anual con la final de abril, del SICORE con tres liquidaciones el mismo día, de generar el SIRE, anular la orden de pago y volver a generarlo, y de una nota de crédito sin factura asociada en las retenciones de IVA y SUSS.
- **E159:** el error de exportar del Diario, el Mayor y los libros IVA queda atado a los filtros con que se pidió (no aparece si llega tarde); el error de la lista de conciliaciones se ve una sola vez, con el detalle; un F.572 sin número confirmado se informa «presentación sin número» (también tras corregirlo a mano); una cotización ilegible se marca en rojo y no deja guardar; la devolución con precio editado no habla de «la orden»; el recálculo de precios de la factura depende solo de la moneda y la cotización; prueba de la cuenta corriente con un pago posterior a «hasta».
- **E131:** el mensaje de saldo disponible de la orden de pago muestra lo libre, una orden que ya no es borrador dice «solo borrador» aunque la versión sea vieja, una caja desactivada con efectivo se puede arquear, una fila adicional con participación 0 y sin vendedor se ignora, y prueba de las advertencias de stock al modificar un borrador (ya andaba).
- **E130:** mensaje del vendedor inactivo con su nombre y qué hacer (también el habitual del cliente cuando hay vendedores adicionales), filas de vendedores adicionales sin vendedor que ya no se descartan en silencio, `exigirMoneda` dentro de la transacción de compras y una sola actualización de la fecha de modificación del presupuesto al guardar una línea.
- **E129:** edición de una orden de pago con control de versión (409 si otra persona la cambió), disponible del comprobante con signo (lo comprometido de más ya no habilita importes), y pruebas de vincular una línea o un movimiento de otra cuenta bancaria, de la tolerancia de conciliación mayor que 31 días, de destildar, editar y volver a tildar cupones y del pedido sin depósito con un artículo sin control de stock.
- **E128:** ventana de un mes para las coincidencias por referencia en la conciliación, propuesta de costo financiero que se quita al destildar todos los cupones, hoja de Ganancias con el impuesto determinado del mes, pagos a cuenta y autorretenido en el PDF y aviso de por qué la devolución quedó limitada, aviso de stock no controlado en un pedido sin depósito; además se quitaron ítems ya resueltos (importación CSV de presupuestos y medio centavo de intereses).
- **E127:** archivos latin1 (Ł, emoji y acentos descompuestos en el Libro de Sueldos), mensaje de cantidad faltante, «Exclusión: 50 %», ayuda de la comisión del rubro, consultas opcionales en destino de IVA y formato de tarjetas, «desde» del comparativo del año anterior, moneda en las filas del PDF del recibo, prueba de Ganancias en cero sin cuenta y corte de los resúmenes programados con el correo caído.
- **E126:** recibo de sueldo largo en dos hojas, aviso del concepto de Ganancias sin cuenta, panel de novedades por convenio, pantallas de Ganancias que distinguen «sin cargar» de un error, y respuestas que no son JSON en el cliente web.
- **E125:** fecha de rechazo de un cheque endosado (contra el pago de la orden), ceros a la izquierda en extractos XLSX, claves foráneas e índices de los vínculos de conciliación e índice de los permisos de exportación; además se quitaron ítems que ya estaban resueltos (arqueo, IIBB, CSV con comillas, fórmulas y número de línea, errores de configuración de ARCA, listas por defecto, kardex, «Controla stock» y `CorreoModule`).
- **E124:** archivos para ARCA con caracteres fuera de latin1 (’ – € …), mensaje del Libro de Sueldos sin el código repetido, plantilla de correo con CRLF igual a la de fábrica y prueba de la clave vacía, tarjeta corporativa sin datos de cheque, import circular de tarjetas, ayuda de la comisión, aplicaciones en moneda extranjera, filtro de correos enviados según permiso, selección del envío masivo al filtrar y cotización del pedido en pesos.
- **E123:** plan de cuentas (alta de cuentas raíz en la pantalla; una cuenta con movimientos o que es cuenta de ajuste no deja de ser imputable), la empresa no puede quedar sin nadie con `rol.administrar` o `usuario.administrar`, año anterior de un febrero bisiesto, Libro de Sueldos sin cantidad en horas extra o vacaciones, texto del certificado de retención de IVA/SUSS (nota de débito, fecha y total) y detalle de la exclusión; además se quitaron ítems que ya estaban resueltos.
- **E122:** Libro de Sueldos (CUIT de la empresa inválido y valores fuera de rango con el concepto, nombre de archivo único), concepto de descuento exento al crear, duplicados de factura de compra, selector de cheques por moneda, observaciones de vacaciones, cálculo de Ganancias al cambiar de recibo y claves de la tabla de ABM, claves foráneas de cobrador, moneda habilitada y formato de tarjeta, y el mensaje de límite de crédito con saldo a favor. Además se sacaron diez menores de ventas y web que ya estaban resueltos.
- **E121:** tercero sin tipo por API, caja con valores que cambia de moneda o sucursal, arqueo de cajas inactivas, cambio de código de un régimen de Ganancias (arrastra a los proveedores; con retenciones ya registradas no se permite); el lote vacío y la periodicidad de ARBA ya estaban resueltos.
- **E120:** correo (configuración parcial, plantillas de fábrica, acuse de lectura solo a clientes, enviados sin pruebas ni errores SMTP para ventas) y tarjetas (descripciones de movimientos, «activa» al modificar, medio de tarjeta corporativa sin caja ni banco).
- **E119:** validación de entradas: parámetros mal formados (fechas, identificadores, números) responden 400 en vez de 500, y las fechas inexistentes como `2026-02-30` se rechazan en todos los formularios y filtros.

El detalle de cada uno está en sus specs, en `docs/superpowers/specs/*pulido*`.

---

## 5. Decisiones tomadas que podrían revisarse

Son casos aceptados a propósito en las entregas.
- **Retenciones de IVA y SUSS:**
  - la parte de una factura cubierta por un anticipo no retiene;
  - las notas de crédito reparten su sobrante sobre lo que queda de cada factura;
  - las facturas M no fuerzan el 100 %;
  - el «exento de IVA» no tiene vencimiento;
  - el PDF es una constancia, porque el certificado oficial lo emite el SIRE, y no se guarda el número de certificado del SIRE.
- **Ganancias:**
  - el tope del ajuste anual comparte el 35 % con la retención del mes;
  - una final de abril cerrada antes de la anual queda con un aviso, y el saldo se maneja fuera del sistema;
  - la tabla 5 de ARCA se reproduce con una tolerancia de un centavo.
- **Comisiones:** un rechazo puede descontarse un mes antes que su cobro, y se compensa solo.
- **Stock, lotes y producción (entregas 61 a 64):**
  - la propuesta de lotes se calcula antes de bloquear el artículo: con dos remitos simultáneos, el segundo da error y se reintenta (no corrompe datos);
  - la devolución de una factura mixta (renglones directos y desde remito) también se descuenta del renglón de remito (criterio conservador);
  - una serie que quedó en −1 en un depósito se regulariza inventariando primero el otro depósito;
  - un documento anterior a activar el control de lote no se anula (se regulariza con un inventario);
  - al encender el costo por depósito, la reclasificación lleva la fecha del día;
  - con insumos manuales y fórmula activa, la orden de producción copia el costo de conversión de la fórmula.
