import { DespachosController } from './comprobantes/despachos.controller';
import { Module } from '@nestjs/common';
import { ArcaModule } from '../arca/arca.module';
import { VerificacionArcaService } from './comprobantes/verificacion-arca.service';
import { ComprobantesController } from './comprobantes/comprobantes.controller';
import { ComprobantesService } from './comprobantes/comprobantes.service';
import { ConsultasComprasController } from './consultas/consultas.controller';
import { ConsultasComprasService } from './consultas/consultas.service';
import { OrdenesController } from './ordenes/ordenes.controller';
import { OrdenesService } from './ordenes/ordenes.service';
import { RecepcionesController } from './recepciones/recepciones.controller';
import { RecepcionesService } from './recepciones/recepciones.service';

@Module({
  imports: [ArcaModule],
  controllers: [OrdenesController, RecepcionesController, ComprobantesController, DespachosController, ConsultasComprasController],
  providers: [OrdenesService, RecepcionesService, ComprobantesService, ConsultasComprasService, VerificacionArcaService],
  exports: [OrdenesService, RecepcionesService, ComprobantesService, ConsultasComprasService],
})
export class ComprasModule {}
