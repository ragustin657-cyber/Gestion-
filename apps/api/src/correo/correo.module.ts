import { Module } from '@nestjs/common';
import { ConfigCorreoService } from './config-correo.service';
import { CorreoController } from './correo.controller';
import { LecturaCorreoController } from './lectura.controller';
import { crearTransporte, TransporteCorreo } from './transporte';

@Module({
  controllers: [CorreoController, LecturaCorreoController],
  providers: [ConfigCorreoService, { provide: TransporteCorreo, useFactory: crearTransporte }],
  exports: [ConfigCorreoService, TransporteCorreo],
})
export class CorreoModule {}
