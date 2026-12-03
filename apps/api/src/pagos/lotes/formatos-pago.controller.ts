import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { esquemaFormatoPago, FORMATO_EJEMPLO, FormatoPago } from './formato-pago';
import { FormatosPagoService } from './formatos-pago.service';

@Controller('tesoreria/formatos-pago')
@RequierePermiso('tesoreria.maestros.editar')
export class FormatosPagoController {
  constructor(private readonly formatos: FormatosPagoService) {}

  @Get() @RequierePermiso()
  listar() {
    return this.formatos.listar();
  }

  @Get('ejemplo') @RequierePermiso()
  ejemplo() {
    return FORMATO_EJEMPLO;
  }

  @Post('vista-previa') @HttpCode(200)
  vistaPrevia(@Body(new ZodValidationPipe(esquemaFormatoPago)) d: FormatoPago) {
    return this.formatos.vistaPrevia(d);
  }

  @Put(':cuentaBancariaId')
  guardar(@Param('cuentaBancariaId', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaFormatoPago)) d: FormatoPago) {
    return this.formatos.guardar(id, d);
  }
}
