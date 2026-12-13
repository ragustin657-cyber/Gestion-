import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosEnvio, EnviosProgramadosService, esquemaEnvio } from './envios.service';

@Controller('informes/envios')
@RequierePermiso('informes.ver', 'informes.programar')
export class EnviosProgramadosController {
  constructor(private readonly envios: EnviosProgramadosService) {}

  @Get()
  listar() {
    return this.envios.listar();
  }

  @Post()
  crear(@Body(new ZodValidationPipe(esquemaEnvio)) d: DatosEnvio) {
    return this.envios.crear(d);
  }

  @Put(':id')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaEnvio)) d: DatosEnvio) {
    return this.envios.modificar(id, d);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.envios.eliminar(id);
  }

  @Post(':id/enviar')
  enviar(@Param('id', ParseUUIDPipe) id: string) {
    return this.envios.enviarAhora(id);
  }
}
