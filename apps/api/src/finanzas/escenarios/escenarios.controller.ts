import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosEscenario, EscenariosFlujoService, esquemaEscenario } from './escenarios.service';

@Controller('tesoreria/escenarios')
export class EscenariosFlujoController {
  constructor(private readonly escenarios: EscenariosFlujoService) {}

  @Get() @RequierePermiso('tesoreria.ver')
  listar() {
    return this.escenarios.listar();
  }

  @Post() @RequierePermiso('tesoreria.ver', 'tesoreria.operar')
  crear(@Body(new ZodValidationPipe(esquemaEscenario)) d: DatosEscenario) {
    return this.escenarios.crear(d);
  }

  @Put(':id') @RequierePermiso('tesoreria.ver', 'tesoreria.operar')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaEscenario)) d: DatosEscenario) {
    return this.escenarios.modificar(id, d);
  }

  @Delete(':id') @RequierePermiso('tesoreria.ver', 'tesoreria.operar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.escenarios.eliminar(id);
  }
}
