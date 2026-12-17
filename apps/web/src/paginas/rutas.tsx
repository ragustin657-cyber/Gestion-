import { TransportistasPage } from './TransportistasPage';
import { RubrosArticulosPage } from '../articulos/RubrosArticulosPage';
import { FacturacionLotesPage } from '../ventas/FacturacionLotesPage';
import { RemitoDevolucionPage } from '../ventas/RemitoDevolucionPage';
import { FceEmitidasPage, FceRecibidasPage } from '../ventas/fce';
import { DespachoImportacionPage } from '../compras/DespachoImportacionPage';
import { ConfigCorreoPage } from '../correo/ConfigCorreoPage';
import { CorreosEnviadosPage } from '../correo/CorreosEnviadosPage';
import { InteresesPage } from '../ventas/InteresesPages';
import { AgendaCobranzasPage, FichaCobranzaPage } from '../ventas/CobranzasPages';
import { ComisionesPage, VendedoresPage } from '../ventas/ComisionesPages';
import { CobradoresPage } from '../ventas/CobradoresPage';
import { CostoTarjetasPage, CuponesTarjetasPage, LiquidacionesTarjetaPage, TarjetasMaestroPage } from '../tesoreria/TarjetasPages';
import { ResumenesTarjetaCorporativaPage, TarjetasCorporativasPage } from '../tesoreria/TarjetasCorporativasPages';
import { ImportarLiquidacionTarjetaPage } from '../tesoreria/ImportacionTarjetas';
import { ReactNode } from 'react';
import { ConfigComprasPage } from '../compras/ConfigComprasPage';
import { AntiguedadDeudaPage } from '../compras/consultas/AntiguedadDeudaPage';
import { BuscadorComprobantesPage } from '../compras/consultas/BuscadorComprobantesPage';
import { ComprobantesCompraPage } from '../compras/consultas/ComprobantesCompraPage';
import { CuentaCorrientePage } from '../compras/consultas/CuentaCorrientePage';
import { LibroIvaComprasPage } from '../compras/consultas/LibroIvaComprasPage';
import { PendientesPage } from '../compras/consultas/PendientesPage';
import { RecepcionesPage } from '../compras/consultas/RecepcionesPage';
import { FacturaProveedorPage } from '../compras/FacturaProveedorPage';
import { OrdenCompraPage } from '../compras/OrdenCompraPage';
import { RecepcionPage } from '../compras/RecepcionPage';
import { DevolucionesProveedorPage, DevolucionProveedorPage } from '../compras/devolucion-proveedor';
import { AprobacionOcPage, OrdenesCompraPage } from '../compras/OrdenesCompraPage';
import { OrdenPagoPage } from '../pagos/OrdenPagoPage';
import { PagoOpPage } from '../pagos/PagoOpPage';
import { LotePagoPage, LotesPagoPage, NuevoLotePage } from '../pagos/LotesPagoPage';
import { ConfigRetencionesPage } from '../pagos/ConfigRetencionesPage';
import { PadronesPage } from '../pagos/PadronesPage';
import { PagosARealizarPage } from '../pagos/PagosARealizarPage';
import { RetencionesPage } from '../pagos/RetencionesPage';
import { AprobacionOpPage, OrdenesPagoPage } from '../pagos/OrdenesPagoPage';
import { ArqueoPage, MovimientosBancariosPage, MovimientosCajaPage, TransferenciasInternasPage } from '../tesoreria/BancosCajasPages';
import { DiferenciaCambioPage } from '../tesoreria/DiferenciaCambioPage';
import { FondosFijosPage } from '../tesoreria/FondosFijosPage';
import { CarteraPage, ChequesPropiosPage, DebitoChequesPropiosPage, RechazoChequesPage } from '../tesoreria/ChequesPages';
import { MovimientosCuentaPage, SaldosPage } from '../tesoreria/ConsultasPages';
import { FlujoFondosPage } from '../tesoreria/FlujoFondosPage';
import { AcreditacionesPage, DepositoPage, PendientesAcreditarPage } from '../tesoreria/DepositosPages';
import { IngresoValoresPage } from '../tesoreria/IngresoValoresPage';
import { RecepcionTrasladosPage, TrasladoPage, ValoresEnTransitoPage } from '../tesoreria/TrasladosPages';
import { ConciliacionesPage } from '../conciliacion/ConciliacionesPage';
import { ConciliacionPage } from '../conciliacion/ConciliacionPage';
import { ReglasPage } from '../conciliacion/ReglasPage';
import { AsientoManualPage } from '../contabilidad/AsientoManualPage';
import { AplicacionPage } from '../ventas/AplicacionPage';
import { ComprobanteVentaPage } from '../ventas/ComprobanteVentaPage';
import { ConfigArcaPage } from '../ventas/ConfigArcaPage';
import { ComprobantesVentaPage, CuentaCorrienteClientesPage, RecibosPage, SaldosClientesPage } from '../ventas/ConsultasVentasPages';
import { ReciboPage } from '../ventas/ReciboPage';
import { ConfigImpuestosPage } from '../impuestos/ConfigImpuestosPage';
import { ConfigStockPage } from '../stock/ConfigStockPage';
import { ListasPreciosPage } from '../ventas/ListasPreciosPage';
import { PedidoVentaPage } from '../ventas/PedidoVentaPage';
import { PedidosPage, RemitosPage as RemitosConsultaPage } from '../ventas/PedidosRemitosPages';
import { RemitoPage } from '../ventas/RemitoPage';
import { DocumentoStockPage } from '../stock/DocumentoStockPage';
import { DocumentosStockPage } from '../stock/DocumentosStockPage';
import { ExistenciasPage } from '../stock/ExistenciasPage';
import { KardexPage } from '../stock/KardexPage';
import { ValuacionPage } from '../stock/ValuacionPage';
import { AjusteInflacionPage } from '../contabilidad/ajuste-inflacion/AjusteInflacionPage';
import { ConfigAjustePage } from '../contabilidad/ajuste-inflacion/ConfigAjustePage';
import { IndicesInflacionPage } from '../contabilidad/ajuste-inflacion/IndicesInflacionPage';
import { ControlArcaPage } from '../impuestos/ControlArcaPage';
import { LibroIvaComprasPage as LibroIvaComprasImpuestosPage, LibroIvaVentasPage } from '../impuestos/LibrosIvaPages';
import { GenerarPresentacionPage, PresentacionesPage } from '../impuestos/PresentacionesPages';
import { PosicionIvaPage } from '../impuestos/PosicionIvaPage';
import { AjusteImpositivoPage } from '../impuestos/AjusteImpositivoPage';
import { DjGananciasPage } from '../impuestos/DjGananciasPage';
import { BienesPersonalesPage } from '../impuestos/BienesPersonalesPage';
import { SociosPage } from '../impuestos/SociosPage';
import { RecaudacionesBancariasPage } from '../impuestos/RecaudacionesBancariasPage';
import { PosicionIibbPage } from '../impuestos/PosicionIibbPage';
import { IngresosProvinciaPage } from '../impuestos/IngresosProvinciaPage';
import { PercepcionesPracticadasPage } from '../impuestos/PercepcionesPracticadasPage';
import { DiarioPage, MayorPage, SumasSaldosPage } from '../contabilidad/ConsultasContablesPages';
import { AsientoPage } from '../contabilidad/DetalleAsiento';
import { AnexoGastosPage, EvolucionPnPage, FlujoEfectivoPage, ResultadosPage, SituacionPage } from '../contabilidad/EstadosPages';
import { NotasPage } from '../contabilidad/NotasPage';
import { ConsolidacionPage } from '../contabilidad/ConsolidacionPage';
import { DistribucionResultadosPage } from '../contabilidad/DistribucionResultadosPage';
import { LibrosPage } from '../contabilidad/LibrosPage';
import { PeriodosPage } from '../contabilidad/PeriodosPage';
import { AntiguedadPage, MargenesPage, RotacionPage, VentasInformePage } from '../informes/InformesPages';
import { TableroPage } from '../informes/TableroPage';
import { AmortizacionPage } from '../bienes-uso/AmortizacionPage';
import { BienesPage, FichaBienPage } from '../bienes-uso/BienesPage';
import { PlanillaBienesPage } from '../bienes-uso/PlanillaBienesPage';
import { PlanillaImpositivaPage } from '../bienes-uso/PlanillaImpositivaPage';
import { RubrosPage } from '../bienes-uso/RubrosPage';
import { ComparacionPage } from '../presupuestos/ComparacionPage';
import { CargasSocialesPage } from '../sueldos/CargasSocialesPage';
import { ConceptosPage } from '../sueldos/ConceptosPage';
import { GananciasTablasPage } from '../sueldos/GananciasPages';
import { GananciasAnualPage } from '../sueldos/GananciasAnualPage';
import { ContribucionesPage } from '../sueldos/ContribucionesPage';
import { VacacionesPage } from '../sueldos/VacacionesPage';
import { LicenciasPage } from '../sueldos/LicenciasPage';
import { SolicitudesPage } from '../sueldos/SolicitudesPage';
import { ConveniosPage } from '../sueldos/ConveniosPage';
import { EmpleadosPage } from '../sueldos/EmpleadosPage';
import { LiquidacionPage } from '../sueldos/LiquidacionPage';
import { LiquidacionesPage } from '../sueldos/LiquidacionesPage';
import { EditorPresupuestoPage, PresupuestosPage } from '../presupuestos/PresupuestosPage';
import { BalancePresupuestadoPage, FinancieroPresupuestoPage } from '../presupuestos/BalancePresupuestadoPage';
import { VentasPresupuestoPage } from '../presupuestos/VentasPresupuestoPage';
import { EnviosProgramadosPage } from '../informes/EnviosProgramadosPage';
import { ArticulosPage } from './ArticulosPage';
import { AuditoriaPage } from './AuditoriaPage';
import { EmpresaPage } from './EmpresaPage';
import { MonedasPage } from './MonedasPage';
import { OrganizacionPage } from './OrganizacionPage';
import { PlanCuentasPage } from './PlanCuentasPage';
import { RolesPage } from './RolesPage';
import { TercerosPage } from './TercerosPage';
import { TesoreriaPage } from './TesoreriaPage';
import { UsuariosPage } from './UsuariosPage';

/** Rutas de las páginas del menú (deben coincidir con MENU). */
import { LotesVencimientosPage, TrazabilidadPage } from '../stock/lotes';
import { FormulasPage } from '../produccion/FormulasPage';
import { OrdenesProduccionPage } from '../produccion/OrdenesProduccionPage';
import { OrdenProduccionPage } from '../produccion/OrdenProduccionPage';

export const RUTAS_PAGINAS: { ruta: string; elemento: ReactNode }[] = [
  { ruta: '/stock/lotes', elemento: <LotesVencimientosPage /> },
  { ruta: '/stock/trazabilidad', elemento: <TrazabilidadPage /> },
  { ruta: '/produccion/formulas', elemento: <FormulasPage /> },
  { ruta: '/produccion/ordenes', elemento: <OrdenesProduccionPage /> },
  { ruta: '/produccion/ordenes/:id', elemento: <OrdenProduccionPage /> },
  { ruta: '/maestros/terceros', elemento: <TercerosPage /> },
  { ruta: '/maestros/articulos', elemento: <ArticulosPage /> },
  { ruta: '/maestros/rubros-articulos', elemento: <RubrosArticulosPage /> },
  { ruta: '/maestros/transportistas', elemento: <TransportistasPage /> },
  { ruta: '/maestros/plan-cuentas', elemento: <PlanCuentasPage /> },
  { ruta: '/maestros/monedas', elemento: <MonedasPage /> },
  { ruta: '/maestros/tesoreria', elemento: <TesoreriaPage /> },
  { ruta: '/maestros/tarjetas', elemento: <TarjetasMaestroPage /> },
  { ruta: '/maestros/tarjetas-corporativas', elemento: <TarjetasCorporativasPage /> },
  { ruta: '/tesoreria/tarjetas-corporativas/resumenes', elemento: <ResumenesTarjetaCorporativaPage /> },
  { ruta: '/maestros/vendedores', elemento: <VendedoresPage /> },
  { ruta: '/maestros/cobradores', elemento: <CobradoresPage /> },
  { ruta: '/ventas/comisiones', elemento: <ComisionesPage /> },
  { ruta: '/ventas/cobranzas', elemento: <AgendaCobranzasPage /> },
  { ruta: '/ventas/intereses', elemento: <InteresesPage /> },
  { ruta: '/ventas/correo', elemento: <ConfigCorreoPage /> },
  { ruta: '/ventas/correos-enviados', elemento: <CorreosEnviadosPage /> },
  { ruta: '/ventas/cobranzas/:terceroId', elemento: <FichaCobranzaPage /> },
  { ruta: '/tesoreria/tarjetas/cupones', elemento: <CuponesTarjetasPage /> },
  { ruta: '/tesoreria/tarjetas/liquidaciones', elemento: <LiquidacionesTarjetaPage /> },
  { ruta: '/tesoreria/tarjetas/importar', elemento: <ImportarLiquidacionTarjetaPage /> },
  { ruta: '/tesoreria/tarjetas/costo', elemento: <CostoTarjetasPage /> },
  { ruta: '/maestros/organizacion', elemento: <OrganizacionPage /> },
  { ruta: '/admin/empresa', elemento: <EmpresaPage /> },
  { ruta: '/admin/usuarios', elemento: <UsuariosPage /> },
  { ruta: '/admin/roles', elemento: <RolesPage /> },
  { ruta: '/admin/auditoria', elemento: <AuditoriaPage /> },
  { ruta: '/admin/compras', elemento: <ConfigComprasPage /> },
  { ruta: '/compras/oc/nueva', elemento: <OrdenCompraPage key="nueva" /> },
  { ruta: '/compras/oc/aprobacion', elemento: <AprobacionOcPage /> },
  { ruta: '/compras/oc/:id', elemento: <OrdenCompraPage /> },
  { ruta: '/compras/oc', elemento: <OrdenesCompraPage /> },
  { ruta: '/compras/recepcion', elemento: <RecepcionPage /> },
  { ruta: '/compras/factura', elemento: <FacturaProveedorPage /> },
  { ruta: '/compras/despacho', elemento: <DespachoImportacionPage /> },
  { ruta: '/compras/devolucion-proveedor', elemento: <DevolucionProveedorPage /> },
  { ruta: '/compras/devoluciones', elemento: <DevolucionesProveedorPage /> },
  { ruta: '/compras/recepciones', elemento: <RecepcionesPage /> },
  { ruta: '/compras/comprobantes', elemento: <ComprobantesCompraPage /> },
  { ruta: '/compras/cuenta-corriente', elemento: <CuentaCorrientePage /> },
  { ruta: '/compras/antiguedad-deuda', elemento: <AntiguedadDeudaPage /> },
  { ruta: '/compras/libro-iva', elemento: <LibroIvaComprasPage /> },
  { ruta: '/compras/buscador', elemento: <BuscadorComprobantesPage /> },
  { ruta: '/compras/pendientes', elemento: <PendientesPage /> },
  { ruta: '/pagos/op/nueva', elemento: <OrdenPagoPage key="nueva" /> },
  { ruta: '/pagos/op/aprobacion', elemento: <AprobacionOpPage /> },
  { ruta: '/pagos/op/:id', elemento: <OrdenPagoPage /> },
  { ruta: '/pagos/op', elemento: <OrdenesPagoPage /> },
  { ruta: '/pagos/pago', elemento: <PagoOpPage /> },
  { ruta: '/pagos/a-realizar', elemento: <PagosARealizarPage /> },
  { ruta: '/pagos/lotes', elemento: <LotesPagoPage /> },
  { ruta: '/pagos/lotes/nuevo', elemento: <NuevoLotePage /> },
  { ruta: '/pagos/lotes/:id', elemento: <LotePagoPage /> },
  { ruta: '/pagos/retenciones', elemento: <RetencionesPage /> },
  { ruta: '/admin/retenciones', elemento: <ConfigRetencionesPage /> },
  { ruta: '/admin/padrones', elemento: <PadronesPage /> },
  { ruta: '/tesoreria/ingreso', elemento: <IngresoValoresPage /> },
  { ruta: '/tesoreria/traslado', elemento: <TrasladoPage /> },
  { ruta: '/tesoreria/recepcion', elemento: <RecepcionTrasladosPage /> },
  { ruta: '/tesoreria/deposito', elemento: <DepositoPage /> },
  { ruta: '/tesoreria/acreditaciones', elemento: <AcreditacionesPage /> },
  { ruta: '/tesoreria/rechazo', elemento: <RechazoChequesPage /> },
  { ruta: '/tesoreria/debito', elemento: <DebitoChequesPropiosPage /> },
  { ruta: '/tesoreria/movimientos-bancarios', elemento: <MovimientosBancariosPage /> },
  { ruta: '/tesoreria/transferencias', elemento: <TransferenciasInternasPage /> },
  { ruta: '/tesoreria/movimientos-caja', elemento: <MovimientosCajaPage /> },
  { ruta: '/tesoreria/arqueo', elemento: <ArqueoPage /> },
  { ruta: '/tesoreria/diferencia-cambio', elemento: <DiferenciaCambioPage /> },
  { ruta: '/tesoreria/fondos-fijos', elemento: <FondosFijosPage /> },
  { ruta: '/tesoreria/saldos', elemento: <SaldosPage /> },
  { ruta: '/tesoreria/cartera', elemento: <CarteraPage /> },
  { ruta: '/tesoreria/en-transito', elemento: <ValoresEnTransitoPage /> },
  { ruta: '/tesoreria/pendientes', elemento: <PendientesAcreditarPage /> },
  { ruta: '/tesoreria/cheques-propios', elemento: <ChequesPropiosPage /> },
  { ruta: '/tesoreria/movimientos', elemento: <MovimientosCuentaPage /> },
  { ruta: '/tesoreria/flujo', elemento: <FlujoFondosPage /> },
  { ruta: '/conciliacion', elemento: <ConciliacionesPage /> },
  { ruta: '/conciliacion/:id', elemento: <ConciliacionPage /> },
  { ruta: '/admin/reglas-conciliacion', elemento: <ReglasPage /> },
  { ruta: '/contabilidad/asiento', elemento: <AsientoManualPage /> },
  { ruta: '/contabilidad/periodos', elemento: <PeriodosPage /> },
  { ruta: '/contabilidad/diario', elemento: <DiarioPage /> },
  { ruta: '/contabilidad/mayor', elemento: <MayorPage /> },
  { ruta: '/contabilidad/sumas-saldos', elemento: <SumasSaldosPage /> },
  { ruta: '/contabilidad/situacion', elemento: <SituacionPage /> },
  { ruta: '/contabilidad/resultados', elemento: <ResultadosPage /> },
  { ruta: '/contabilidad/evolucion-pn', elemento: <EvolucionPnPage /> },
  { ruta: '/contabilidad/flujo-efectivo', elemento: <FlujoEfectivoPage /> },
  { ruta: '/contabilidad/anexo-gastos', elemento: <AnexoGastosPage /> },
  { ruta: '/contabilidad/notas', elemento: <NotasPage /> },
  { ruta: '/contabilidad/consolidacion', elemento: <ConsolidacionPage /> },
  { ruta: '/contabilidad/distribucion-resultados', elemento: <DistribucionResultadosPage /> },
  { ruta: '/contabilidad/libros', elemento: <LibrosPage /> },
  { ruta: '/contabilidad/asientos/:id', elemento: <AsientoPage /> },
  { ruta: '/ventas/comprobante', elemento: <ComprobanteVentaPage /> },
  { ruta: '/ventas/fce', elemento: <FceEmitidasPage /> },
  { ruta: '/compras/fce', elemento: <FceRecibidasPage /> },
  { ruta: '/ventas/recibo', elemento: <ReciboPage /> },
  { ruta: '/ventas/aplicacion', elemento: <AplicacionPage /> },
  { ruta: '/ventas/aplicaciones', elemento: <AplicacionPage /> },
  { ruta: '/ventas/comprobantes', elemento: <ComprobantesVentaPage /> },
  { ruta: '/ventas/recibos', elemento: <RecibosPage /> },
  { ruta: '/ventas/cuenta-corriente', elemento: <CuentaCorrienteClientesPage /> },
  { ruta: '/ventas/saldos', elemento: <SaldosClientesPage /> },
  { ruta: '/admin/arca', elemento: <ConfigArcaPage /> },
  { ruta: '/impuestos/generar', elemento: <GenerarPresentacionPage /> },
  { ruta: '/impuestos/posicion-iva', elemento: <PosicionIvaPage /> },
  { ruta: '/impuestos/ajuste-inflacion', elemento: <AjusteImpositivoPage /> },
  { ruta: '/impuestos/dj-ganancias', elemento: <DjGananciasPage /> },
  { ruta: '/impuestos/bienes-personales', elemento: <BienesPersonalesPage /> },
  { ruta: '/impuestos/socios', elemento: <SociosPage /> },
  { ruta: '/impuestos/recaudaciones-bancarias', elemento: <RecaudacionesBancariasPage /> },
  { ruta: '/impuestos/iibb', elemento: <PosicionIibbPage /> },
  { ruta: '/impuestos/ingresos-por-provincia', elemento: <IngresosProvinciaPage /> },
  { ruta: '/impuestos/percepciones-practicadas', elemento: <PercepcionesPracticadasPage /> },
  { ruta: '/impuestos/control-arca', elemento: <ControlArcaPage /> },
  { ruta: '/impuestos/libro-iva-ventas', elemento: <LibroIvaVentasPage /> },
  { ruta: '/impuestos/libro-iva-compras', elemento: <LibroIvaComprasImpuestosPage /> },
  { ruta: '/impuestos/presentaciones', elemento: <PresentacionesPage /> },
  { ruta: '/admin/impuestos', elemento: <ConfigImpuestosPage /> },
  { ruta: '/admin/indices-inflacion', elemento: <IndicesInflacionPage /> },
  { ruta: '/admin/stock', elemento: <ConfigStockPage /> },
  { ruta: '/maestros/listas-precios', elemento: <ListasPreciosPage /> },
  { ruta: '/ventas/pedido', elemento: <PedidoVentaPage /> },
  { ruta: '/ventas/remito', elemento: <RemitoPage /> },
  { ruta: '/ventas/remito-devolucion', elemento: <RemitoDevolucionPage /> },
  { ruta: '/ventas/facturacion-lotes', elemento: <FacturacionLotesPage /> },
  { ruta: '/ventas/pedidos', elemento: <PedidosPage /> },
  { ruta: '/ventas/remitos', elemento: <RemitosConsultaPage /> },
  { ruta: '/stock/transferencia', elemento: <DocumentoStockPage key="t" tipo="TRANSFERENCIA" /> },
  { ruta: '/stock/inventario', elemento: <DocumentoStockPage key="i" tipo="INVENTARIO" /> },
  { ruta: '/stock/inicial', elemento: <DocumentoStockPage key="n" tipo="INICIAL" /> },
  { ruta: '/stock/salida', elemento: <DocumentoStockPage key="s" tipo="SALIDA" /> },
  { ruta: '/stock/documentos', elemento: <DocumentosStockPage /> },
  { ruta: '/stock/existencias', elemento: <ExistenciasPage /> },
  { ruta: '/stock/kardex', elemento: <KardexPage /> },
  { ruta: '/stock/valuacion', elemento: <ValuacionPage /> },
  { ruta: '/admin/ajuste-inflacion', elemento: <ConfigAjustePage /> },
  { ruta: '/contabilidad/ajuste-inflacion', elemento: <AjusteInflacionPage /> },
  { ruta: '/maestros/rubros-bienes', elemento: <RubrosPage /> },
  { ruta: '/contabilidad/bienes', elemento: <BienesPage /> },
  { ruta: '/contabilidad/bienes/:id', elemento: <FichaBienPage /> },
  { ruta: '/contabilidad/amortizacion', elemento: <AmortizacionPage /> },
  { ruta: '/contabilidad/planilla-bienes', elemento: <PlanillaBienesPage /> },
  { ruta: '/contabilidad/planilla-impositiva', elemento: <PlanillaImpositivaPage /> },
  { ruta: '/informes/tablero', elemento: <TableroPage /> },
  { ruta: '/informes/presupuestos', elemento: <PresupuestosPage /> },
  { ruta: '/informes/presupuestos/:id', elemento: <EditorPresupuestoPage /> },
  { ruta: '/informes/presupuesto-real', elemento: <ComparacionPage /> },
  { ruta: '/informes/presupuesto-balance', elemento: <BalancePresupuestadoPage /> },
  { ruta: '/informes/presupuesto-financiero', elemento: <FinancieroPresupuestoPage /> },
  { ruta: '/informes/presupuesto-ventas', elemento: <VentasPresupuestoPage /> },
  { ruta: '/informes/envios', elemento: <EnviosProgramadosPage /> },
  { ruta: '/sueldos/empleados', elemento: <EmpleadosPage /> },
  { ruta: '/sueldos/convenios', elemento: <ConveniosPage /> },
  { ruta: '/sueldos/conceptos', elemento: <ConceptosPage /> },
  { ruta: '/sueldos/ganancias/tablas', elemento: <GananciasTablasPage /> },
  { ruta: '/sueldos/ganancias/anual', elemento: <GananciasAnualPage /> },
  { ruta: '/sueldos/contribuciones', elemento: <ContribucionesPage /> },
  { ruta: '/sueldos/vacaciones', elemento: <VacacionesPage /> },
  { ruta: '/sueldos/licencias', elemento: <LicenciasPage /> },
  { ruta: '/sueldos/solicitudes', elemento: <SolicitudesPage /> },
  { ruta: '/sueldos/cargas-sociales', elemento: <CargasSocialesPage /> },
  { ruta: '/sueldos/liquidaciones', elemento: <LiquidacionesPage /> },
  { ruta: '/sueldos/liquidaciones/:id', elemento: <LiquidacionPage /> },
  { ruta: '/informes/ventas', elemento: <VentasInformePage /> },
  { ruta: '/informes/margenes', elemento: <MargenesPage /> },
  { ruta: '/informes/antiguedad', elemento: <AntiguedadPage /> },
  { ruta: '/informes/rotacion', elemento: <RotacionPage /> },
];
