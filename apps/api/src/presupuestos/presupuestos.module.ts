import { Global, Module } from '@nestjs/common';
import { CargaPresupuestoService } from './carga.service';
import { ComparacionService } from './comparacion.service';
import { PresupuestosController } from './presupuestos.controller';
import { PresupuestosService } from './presupuestos.service';
import { PresupuestoPatrimonialService } from './patrimonial.service';
import { PresupuestoVentasService } from './ventas.service';

@Global()
@Module({
  controllers: [PresupuestosController],
  providers: [PresupuestosService, PresupuestoPatrimonialService, PresupuestoVentasService, CargaPresupuestoService, ComparacionService],
  exports: [PresupuestosService, ComparacionService],
})
export class PresupuestosModule {}
