import { Body, Controller, Delete, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { DatosMejora, DatosRevaluo, esquemaMejora, esquemaRevaluo, MejorasService } from './mejoras.service';

@Controller('bienes-uso/:id')
@RequierePermiso('bienes.gestionar')
export class MejorasController {
  constructor(private readonly mejoras: MejorasService) {}

  @Post('mejoras')
  crear(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMejora)) d: DatosMejora) {
    return this.mejoras.crear(id, d);
  }

  /** E85: revalúo técnico. */
  @Post('revaluos')
  revaluar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaRevaluo)) d: DatosRevaluo) {
    return this.mejoras.revaluar(id, d);
  }

  @Delete('mejoras/:mejoraId')
  eliminar(@Param('id', ParseUUIDPipe) id: string, @Param('mejoraId', ParseUUIDPipe) mejoraId: string) {
    return this.mejoras.eliminar(id, mejoraId);
  }
}
