import { Module } from '@nestjs/common';
import { AsientosModule } from '../contabilidad/asientos/asientos.module';
import { ContabilizacionService } from './contabilizacion.service';
import { VacacionesController } from './vacaciones.controller';
import { VacacionesService } from './vacaciones.service';
import { EmbargosController } from './embargos.controller';
import { EmbargosService } from './embargos.service';
import { FeriadosController } from './feriados.controller';
import { LicenciasController } from './licencias.controller';
import { SolicitudesController } from './solicitudes.controller';
import { SolicitudesService } from './solicitudes.service';
import { LicenciasService } from './licencias.service';
import { FeriadosService } from './feriados.service';
import { LsdDatosController } from './lsd-datos.controller';
import { LsdDatosService } from './lsd-datos.service';
import { ReduccionesController } from './reducciones.controller';
import { ReduccionesService } from './reducciones.service';
import { EgresosController } from './egresos.controller';
import { EgresosService } from './egresos.service';
import { F931Controller } from './f931.controller';
import { F931Service } from './f931.service';
import { AnualGananciasController } from './ganancias/anual.controller';
import { F1359Controller } from './ganancias/f1359.controller';
import { F1359Service } from './ganancias/f1359.service';
import { AnualGananciasService } from './ganancias/anual.service';
import { F572Controller } from './ganancias/f572.controller';
import { F572Service } from './ganancias/f572.service';
import { RetencionGananciasService } from './ganancias/retencion.service';
import { TablasGananciasController } from './ganancias/tablas.controller';
import { TablasGananciasService } from './ganancias/tablas.service';
import { LsdController } from './lsd.controller';
import { LsdService } from './lsd.service';
import { PagosSueldosController } from './pagos.controller';
import { PagosSueldosService } from './pagos.service';
import { ContribucionesController } from './contribuciones.controller';
import { ContribucionesService } from './contribuciones.service';
import { LiquidacionesController } from './liquidaciones.controller';
import { LiquidacionesService } from './liquidaciones.service';
import { MaestrosSueldosController } from './maestros.controller';
import { MaestrosSueldosService } from './maestros.service';
import { SalidasSueldosController } from './salidas.controller';

@Module({
  imports: [AsientosModule],
  controllers: [LsdDatosController, SolicitudesController, LicenciasController, FeriadosController, ReduccionesController, EmbargosController, F1359Controller, AnualGananciasController, F572Controller, TablasGananciasController, LsdController, VacacionesController, EgresosController, F931Controller, PagosSueldosController, ContribucionesController, MaestrosSueldosController, LiquidacionesController, SalidasSueldosController],
  providers: [LsdDatosService, SolicitudesService, LicenciasService, FeriadosService, ReduccionesService, EmbargosService, F1359Service, AnualGananciasService, RetencionGananciasService, F572Service, TablasGananciasService, LsdService, VacacionesService, EgresosService, F931Service, PagosSueldosService, ContabilizacionService, ContribucionesService, MaestrosSueldosService, LiquidacionesService],
  exports: [TablasGananciasService, ContribucionesService, MaestrosSueldosService, LiquidacionesService],
})
export class SueldosModule {}
