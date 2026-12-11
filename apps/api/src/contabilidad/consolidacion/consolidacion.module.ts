import { Module } from '@nestjs/common';
import { ContabilidadModule } from '../contabilidad.module';
import { ConsolidacionController } from './consolidacion.controller';
import { ConsolidacionService } from './consolidacion.service';

@Module({
  imports: [ContabilidadModule],
  controllers: [ConsolidacionController],
  providers: [ConsolidacionService],
})
export class ConsolidacionModule {}
