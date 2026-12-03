import { Global, Module } from '@nestjs/common';
import { ConfigPagosController } from './config/config-pagos.controller';
import { ConfigPagosService } from './config/config-pagos.service';
import { PadronController } from './padron/padron.controller';
import { PadronService } from './padron/padron.service';
import { RetencionesService } from './retenciones/retenciones.service';
import { OrdenesPagoController } from './ordenes/ordenes-pago.controller';
import { OrdenesPagoService } from './ordenes/ordenes-pago.service';
import { PagoService } from './ordenes/pago.service';
import { AnulacionPagoService } from './ordenes/anulacion.service';
import { ConsultasPagosController } from './consultas/consultas-pagos.controller';
import { ConsultasPagosService } from './consultas/consultas-pagos.service';
import { FormatosPagoController } from './lotes/formatos-pago.controller';
import { FormatosPagoService } from './lotes/formatos-pago.service';
import { LotesPagoController } from './lotes/lotes.controller';
import { LotesPagoService } from './lotes/lotes.service';

@Global()
@Module({
  controllers: [ConfigPagosController, PadronController, OrdenesPagoController, ConsultasPagosController, FormatosPagoController, LotesPagoController],
  providers: [ConfigPagosService, PadronService, RetencionesService, OrdenesPagoService, PagoService, AnulacionPagoService, ConsultasPagosService, FormatosPagoService, LotesPagoService],
  exports: [ConfigPagosService, PadronService, RetencionesService, OrdenesPagoService],
})
export class PagosModule {}
