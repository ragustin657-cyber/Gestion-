import { Module } from '@nestjs/common';
import { FormulasController } from './formulas.controller';
import { FormulasService } from './formulas.service';

/** E63: producción (fórmulas y órdenes). */
@Module({
  controllers: [FormulasController],
  providers: [FormulasService],
  exports: [FormulasService],
})
export class ProduccionModule {}
