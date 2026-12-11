import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad.module';
import { JuegoCompletoController } from './juego-completo.controller';
import { NotasController } from './notas.controller';
import { NotasService } from './notas.service';

/** Notas y juego completo de estados contables (E74). Aparte de ContabilidadModule para usar la planilla de bienes de uso sin dependencia circular. */
@Module({
  imports: [ContabilidadModule],
  controllers: [NotasController, JuegoCompletoController],
  providers: [NotasService],
})
export class EstadosCompletosModule {}
