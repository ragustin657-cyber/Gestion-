import { MailVentasService } from './comprobantes/mail-ventas.service';
import { FceRegistroService } from './fce/registro.service';
import { FceComprasController, FceVentasController } from './fce/fce.controller';
import { LotesFacturacionController } from './lotes/lotes.controller';
import { CotController } from './remitos/cot/cot.controller';
import { ConfigCotService } from './remitos/cot/config-cot.service';
import { CotService } from './remitos/cot/cot.service';
import { LotesFacturacionService } from './lotes/lotes.service';
import { ObligacionFceService } from './fce/obligacion.service';
import { MailCobranzasService } from './cobranzas/mail.service';
import { CorreoModule } from '../correo/correo.module';
import { LiquidacionesInteresesService } from './intereses/liquidaciones.service';
import { InteresesCalculoService } from './intereses/calculo.service';
import { InteresesController } from './intereses/intereses.controller';
import { ConfigInteresesService } from './intereses/config.service';
import { AgendaCobranzasService } from './cobranzas/agenda.service';
import { CobranzasController } from './cobranzas/cobranzas.controller';
import { GestionesService } from './cobranzas/gestiones.service';
import { LiquidacionesComisionesService } from './comisiones/liquidaciones.service';
import { ComisionesCalculoService } from './comisiones/calculo.service';
import { ObjetivosVendedorService } from './comisiones/objetivos.service';
import { CobradoresService } from './cobradores/cobradores.service';
import { CobradoresController } from './cobradores/cobradores.controller';
import { ComisionesController } from './comisiones/comisiones.controller';
import { VendedoresService } from './comisiones/vendedores.service';
import { OrigenesVenta } from './comprobantes/origenes';
import { PercepcionesVentaService } from './percepciones/percepciones.service';
import { PendientesFacturarController, RemitosController } from './remitos/remitos.controller';
import { RemitosService } from './remitos/remitos.service';
import { PedidosController } from './pedidos/pedidos.controller';
import { PedidosService } from './pedidos/pedidos.service';
import { PreciosController } from './precios/precios.controller';
import { PreciosService } from './precios/precios.service';
import { Module } from '@nestjs/common';
import { SueldosModule } from '../sueldos/sueldos.module';
import { ArcaModule } from '../arca/arca.module';
import { ComprobantesVentaController } from './comprobantes/comprobantes.controller';
import { ComprobantesVentaService } from './comprobantes/comprobantes.service';
import { EmisionService } from './emision/emision.service';
import { AplicacionesController } from './aplicaciones/aplicaciones.controller';
import { AplicacionesService } from './aplicaciones/aplicaciones.service';
import { RecibosController } from './recibos/recibos.controller';
import { RecibosService } from './recibos/recibos.service';
import { ConsultasVentasController } from './consultas/consultas-ventas.controller';
import { ConsultasVentasService } from './consultas/consultas-ventas.service';
import { DatosVentasController } from './consultas/datos-ventas.controller';

import { DevolucionesProveedorController } from '../compras/devoluciones/devoluciones-proveedor.controller';
import { DevolucionesProveedorService } from '../compras/devoluciones/devoluciones-proveedor.service';

@Module({
  imports: [ArcaModule, SueldosModule, CorreoModule],
  // E60: las devoluciones al proveedor reusan remitos, traslado y COT de ventas
  controllers: [CobradoresController, DevolucionesProveedorController, PreciosController, PedidosController, RemitosController, PendientesFacturarController, DatosVentasController, ConsultasVentasController, ComprobantesVentaController, AplicacionesController, RecibosController, ComisionesController, CobranzasController, InteresesController, FceVentasController, FceComprasController, LotesFacturacionController, CotController],
  providers: [PreciosService, PedidosService, RemitosService, OrigenesVenta, PercepcionesVentaService, ComprobantesVentaService, EmisionService, AplicacionesService, RecibosService, ConsultasVentasService, VendedoresService, ComisionesCalculoService, LiquidacionesComisionesService, ObjetivosVendedorService, CobradoresService, GestionesService, AgendaCobranzasService, ConfigInteresesService, InteresesCalculoService, LiquidacionesInteresesService, MailCobranzasService, MailVentasService, ObligacionFceService, FceRegistroService, LotesFacturacionService, ConfigCotService, CotService, DevolucionesProveedorService],
  exports: [ComprobantesVentaService, EmisionService, AplicacionesService, AgendaCobranzasService, MailCobranzasService],
})
export class VentasModule {}
