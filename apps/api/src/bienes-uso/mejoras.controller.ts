import { Body, Controller, Delete, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { DatosMejora, esquemaMejora, MejorasService } from './mejoras.service';

@Controller('bienes-uso/:id/mejoras')
@RequierePermiso('bienes.gestionar')
export class MejorasController {
  constructor(private readonly mejoras: MejorasService) {}

  @Post()
  crear(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaMejora)) d: DatosMejora) {
    return this.mejoras.crear(id, d);
  }

  @Delete(':mejoraId')
  eliminar(@Param('id', ParseUUIDPipe) id: string, @Param('mejoraId', ParseUUIDPipe) mejoraId: string) {
    return this.mejoras.eliminar(id, mejoraId);
  }
}
