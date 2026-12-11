import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { esUuid, zTextoOpcional } from '../../comun/esquemas';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { zFecha, zMotivo } from '../../compras/comun';
import { DatosDistribucion, DESTINOS, DistribucionResultadosService } from './distribucion.service';

const esquema = z.object({
  ejercicioId: z.string().uuid(),
  fecha: zFecha,
  acta: zTextoOpcional.pipe(z.string().max(200).optional().nullable()),
  confirmarReservaMenor: z.boolean().optional(),
  destinos: z.array(z.object({
    destino: z.enum(DESTINOS),
    importe: z.number().positive('El importe debe ser mayor que cero').max(1e15),
    cuentaContableId: z.string().uuid().optional(),
  })).max(50),
});

@Controller('contabilidad/distribucion-resultados')
@RequierePermiso('contabilidad.cerrar')
export class DistribucionResultadosController {
  constructor(private readonly distribucion: DistribucionResultadosService) {}

  @Get()
  @RequierePermiso('plancuentas.ver')
  listar() {
    return this.distribucion.listar();
  }

  @Get('previa')
  @RequierePermiso('plancuentas.ver')
  previa(@Query('ejercicioId') ejercicioId: string, @Query('fecha') fecha: string) {
    if (!ejercicioId || !esUuid(ejercicioId)) throw new BadRequestException('Indique el ejercicio');
    const f = zFecha.safeParse(fecha);
    if (!f.success) throw new BadRequestException('Indique la fecha de la asamblea');
    return this.distribucion.previa(ejercicioId, f.data);
  }

  @Post()
  registrar(@Body(new ZodValidationPipe(esquema)) d: DatosDistribucion) {
    return this.distribucion.registrar(d);
  }

  @Post(':id/anular')
  @HttpCode(200)
  anular(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(z.object({ motivo: zMotivo }))) d: { motivo: string }) {
    return this.distribucion.anular(id, d.motivo);
  }
}
