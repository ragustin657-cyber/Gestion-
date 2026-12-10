import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { ComprobantesService, FiltroComprobantes } from './comprobantes.service';
import { DatosAutorizacion, DatosComprobante, esquemaAnular, esquemaAutorizacion, esquemaComprobante } from './dto';

@Controller('compras/comprobantes')
export class ComprobantesController {
  constructor(private readonly comprobantes: ComprobantesService) {}

  @Get()
  @RequierePermiso('fc.ver')
  listar(@Query() f: FiltroComprobantes) {
    return this.comprobantes.listar(f);
  }

  /** Opciones de la carga de compras (E40): si el prorrateo del crédito fiscal está activo, para mostrar el destino del crédito de IVA. */
  @Get('opciones')
  @RequierePermiso('fc.ver')
  opciones() {
    return this.comprobantes.opciones();
  }

  @Get(':id')
  @RequierePermiso('fc.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.comprobantes.obtener(id);
  }

  @Post()
  @RequierePermiso('fc.crear')
  crear(@Body(new ZodValidationPipe(esquemaComprobante)) d: DatosComprobante) {
    return this.comprobantes.crear(d);
  }

  @Patch(':id/destino-iva')
  @RequierePermiso('fc.crear')
  destinoIva(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ destinoCreditoIva: z.enum(['GRAVADO', 'EXENTO', 'COMUN']) }))) b: { destinoCreditoIva: 'GRAVADO' | 'EXENTO' | 'COMUN' }) {
    return this.comprobantes.cambiarDestinoIva(id, b.destinoCreditoIva);
  }

  /** E69: vuelve a consultar el comprobante en ARCA. */
  @Post(':id/verificar-arca')
  @HttpCode(200)
  @RequierePermiso('fc.crear')
  verificarArca(@Param('id', ParseUUIDPipe) id: string) {
    return this.comprobantes.verificarArca(id);
  }

  /** E69: corrige el código de autorización y vuelve a verificar. */
  @Patch(':id/autorizacion')
  @RequierePermiso('fc.crear')
  autorizacion(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaAutorizacion)) b: DatosAutorizacion) {
    return this.comprobantes.corregirAutorizacion(id, b);
  }

  @Post(':id/anular')
  @HttpCode(200)
  @RequierePermiso('fc.anular')
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaAnular)) b: { motivo: string }) {
    return this.comprobantes.anular(id, b.motivo);
  }
}
