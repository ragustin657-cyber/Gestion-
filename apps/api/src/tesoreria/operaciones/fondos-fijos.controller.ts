import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosRendicion, DatosReposicion, esquemaMotivoReapertura, esquemaRendicion, esquemaReposicion } from './dto';
import { FondosFijosService } from './fondos-fijos.service';

@Controller('tesoreria/fondos-fijos')
export class FondosFijosController {
  constructor(private readonly servicio: FondosFijosService) {}

  @Get() @RequierePermiso('tesoreria.ver')
  resumen() {
    return this.servicio.resumen();
  }

  @Get('rendiciones') @RequierePermiso('tesoreria.ver')
  listar(@Query() q: { pagina?: string; porPagina?: string; cajaId?: string; estado?: string }) {
    return this.servicio.listar(q);
  }

  @Get('rendiciones/:id') @RequierePermiso('tesoreria.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.obtener(id);
  }

  @Post('rendiciones') @RequierePermiso('tesoreria.operar')
  crear(@Body(new ZodValidationPipe(esquemaRendicion)) d: DatosRendicion) {
    return this.servicio.crear(d);
  }

  @Put('rendiciones/:id') @RequierePermiso('tesoreria.operar')
  editar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaRendicion)) d: DatosRendicion) {
    return this.servicio.editar(id, d);
  }

  @Post('rendiciones/:id/presentar') @RequierePermiso('tesoreria.operar')
  presentar(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.presentar(id);
  }

  @Post('rendiciones/:id/rechazar') @RequierePermiso('tesoreria.aceptar')
  rechazar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivoReapertura)) d: { motivo: string }) {
    return this.servicio.rechazar(id, d.motivo);
  }

  @Post('rendiciones/:id/aprobar') @RequierePermiso('tesoreria.aceptar')
  aprobar(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.aprobar(id);
  }

  @Post('rendiciones/:id/reponer') @RequierePermiso('tesoreria.aceptar')
  reponer(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaReposicion)) d: DatosReposicion) {
    return this.servicio.reponer(id, d);
  }

  @Post('rendiciones/:id/anular') @RequierePermiso('tesoreria.anular')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMotivoReapertura)) d: { motivo: string }) {
    return this.servicio.anular(id, d.motivo);
  }
}
