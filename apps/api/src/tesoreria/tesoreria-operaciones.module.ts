import { FlujoService } from '../finanzas/flujo.service';
import { EscenariosFlujoController } from '../finanzas/escenarios/escenarios.controller';
import { EscenariosFlujoService } from '../finanzas/escenarios/escenarios.service';
import { Global, Module } from '@nestjs/common';
import { CarteraService } from './operaciones/cartera.service';
import { ConsultasTesoreriaController } from './operaciones/consultas.controller';
import { ConsultasTesoreriaService } from './operaciones/consultas.service';
import { TrasladosController } from './operaciones/traslados.controller';
import { TrasladosService } from './operaciones/traslados.service';
import { AcreditacionesService } from './operaciones/acreditaciones.service';
import { DepositosController } from './operaciones/depositos.controller';
import { DepositosService } from './operaciones/depositos.service';
import { ChequesPropiosService } from './operaciones/cheques-propios.service';
import { BancosCajasController } from './operaciones/bancos-cajas.controller';
import { BancosService } from './operaciones/bancos.service';
import { CajasService } from './operaciones/cajas.service';
import { ChequesController } from './operaciones/cheques.controller';
import { RechazosService } from './operaciones/rechazos.service';
import { IngresosController } from './operaciones/ingresos.controller';
import { IngresosService } from './operaciones/ingresos.service';
import { TarjetasController } from './operaciones/tarjetas.controller';
import { TarjetasService } from './operaciones/tarjetas.service';
import { ImportacionTarjetasController } from './operaciones/importacion-tarjetas.controller';
import { ImportacionTarjetasService } from './operaciones/importacion-tarjetas.service';
import { ContracargosService } from './operaciones/contracargos.service';
import { TarjetasCorporativasController } from './operaciones/tarjetas-corporativas.controller';
import { TarjetasCorporativasService } from './operaciones/tarjetas-corporativas.service';
import { FondosFijosController } from './operaciones/fondos-fijos.controller';
import { FondosFijosService } from './operaciones/fondos-fijos.service';
import { DiferenciaCambioController } from './operaciones/diferencia-cambio.controller';
import { DiferenciaCambioService } from './operaciones/diferencia-cambio.service';

@Global()
@Module({
  controllers: [TarjetasCorporativasController, ImportacionTarjetasController, FondosFijosController, DiferenciaCambioController, TarjetasController, IngresosController, BancosCajasController, ChequesController, DepositosController, TrasladosController, ConsultasTesoreriaController, EscenariosFlujoController],
  providers: [TarjetasCorporativasService, ContracargosService, ImportacionTarjetasService, FondosFijosService, DiferenciaCambioService, TarjetasService, CarteraService, IngresosService, BancosService, CajasService, ChequesPropiosService, RechazosService, DepositosService, AcreditacionesService, TrasladosService, ConsultasTesoreriaService, FlujoService, EscenariosFlujoService],
  exports: [TarjetasService, CarteraService, ConsultasTesoreriaService, BancosService, IngresosService],
})
export class TesoreriaOperacionesModule {}
