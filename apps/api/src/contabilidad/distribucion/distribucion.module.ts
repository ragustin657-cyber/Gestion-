import { Module } from '@nestjs/common';
import { DistribucionResultadosController } from './distribucion.controller';
import { DistribucionResultadosService } from './distribucion.service';

@Module({ controllers: [DistribucionResultadosController], providers: [DistribucionResultadosService] })
export class DistribucionResultadosModule {}
