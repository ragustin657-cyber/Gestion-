import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosTablero, esquemaTablero, TablerosService } from './tableros.service';

@Controller('informes')
@RequierePermiso('informes.ver')
export class TablerosController {
  constructor(private readonly tableros: TablerosService) {}

  @Get('tableros')
  listar() {
    return this.tableros.listar();
  }

  @Post('tableros')
  crear(@Body(new ZodValidationPipe(esquemaTablero)) d: DatosTablero) {
    return this.tableros.crear(d);
  }

  @Put('tableros/:id')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaTablero)) d: DatosTablero) {
    return this.tableros.modificar(id, d);
  }

  @Delete('tableros/:id')
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.tableros.eliminar(id);
  }

  @Get('indicadores')
  indicadores(@Query() q: Record<string, string | undefined>) {
    return this.tableros.indicadores(q);
  }
}
