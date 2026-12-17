import { Body, Controller, Get, Post, Put, Query } from '@nestjs/common';
import { RequiereAlguno } from '../auth/requiere-permiso.decorator';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { ConfigCorreoService } from './config-correo.service';
import { DatosConfigCorreo, esquemaConfigCorreo, esquemaEnviados, esquemaPrueba } from './dto';

@Controller('correo')
export class CorreoController {
  constructor(private readonly config: ConfigCorreoService) {}

  @Get('configuracion') @RequierePermiso('correo.configurar')
  ver() { return this.config.ver(); }

  @Put('configuracion') @RequierePermiso('correo.configurar')
  guardar(@Body(new ZodValidationPipe(esquemaConfigCorreo)) d: DatosConfigCorreo) { return this.config.guardar(d); }

  @Get('enviados') @RequiereAlguno('correo.configurar', 'venta.ver')
  enviados(@Query(new ZodValidationPipe(esquemaEnviados)) f: { tipo?: string; desde?: string; hasta?: string; pagina: number }) { return this.config.enviados(f); }

  @Post('prueba') @RequierePermiso('correo.configurar')
  prueba(@Body(new ZodValidationPipe(esquemaPrueba)) d: { destinatario: string }) { return this.config.prueba(d.destinatario); }
}
