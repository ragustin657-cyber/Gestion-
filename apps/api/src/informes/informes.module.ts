import { VentasModule } from '../ventas/ventas.module';
import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad/contabilidad.module';
import { CorreoModule } from '../correo/correo.module';
import { EnviosProgramadosController } from './envios/envios.controller';
import { EnviosProgramadosService } from './envios/envios.service';
import { ExportarInformesService } from './exportar-informes.service';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';
import { TablerosController } from './tableros/tableros.controller';
import { TablerosService } from './tableros/tableros.service';

@Module({
  imports: [ContabilidadModule, CorreoModule, VentasModule],
  controllers: [EnviosProgramadosController, TablerosController, InformesController],
  providers: [InformesService, ExportarInformesService, EnviosProgramadosService, TablerosService],
})
export class InformesModule {}
