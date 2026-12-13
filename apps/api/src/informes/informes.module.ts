import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad/contabilidad.module';
import { CorreoModule } from '../correo/correo.module';
import { EnviosProgramadosController } from './envios/envios.controller';
import { EnviosProgramadosService } from './envios/envios.service';
import { ExportarInformesService } from './exportar-informes.service';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';

@Module({
  imports: [ContabilidadModule, CorreoModule],
  controllers: [EnviosProgramadosController, InformesController],
  providers: [InformesService, ExportarInformesService, EnviosProgramadosService],
})
export class InformesModule {}
