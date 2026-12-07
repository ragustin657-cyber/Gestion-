import { Global, Module } from '@nestjs/common';
import { AprobacionesService } from './aprobaciones.service';

@Global()
@Module({ providers: [AprobacionesService], exports: [AprobacionesService] })
export class AprobacionesModule {}
