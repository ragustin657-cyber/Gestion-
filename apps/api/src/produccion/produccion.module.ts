import { Module } from '@nestjs/common';
import { FormulasController } from './formulas.controller';
import { FormulasService } from './formulas.service';
import { OrdenesProduccionController } from './ordenes.controller';
import { OrdenesProduccionService } from './ordenes.service';

/** E63: producción (fórmulas y órdenes). */
@Module({
  controllers: [FormulasController, OrdenesProduccionController],
  providers: [FormulasService, OrdenesProduccionService],
  exports: [FormulasService],
})
export class ProduccionModule {}
