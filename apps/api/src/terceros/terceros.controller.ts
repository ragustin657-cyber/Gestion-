import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { esUuid } from '../comun/esquemas';
import { ZodValidationPipe } from '../comun/zod.pipe';
import {
  AltaTercero, esquemaAltaTercero, esquemaIibb, esquemaModTercero, IibbTercero, ModTercero,
} from './dto';
import { FiltroTerceros, TercerosService } from './terceros.service';

@Controller('terceros')
export class TercerosController {
  constructor(private readonly terceros: TercerosService) {}

  @Get()
  @RequierePermiso('tercero.ver')
  listar(@Query() f: Omit<FiltroTerceros, 'ids'> & { ids?: string }) {
    // E67: terceros pedidos por id (los elegidos en las pantallas), hasta 200
    // Un ids repetido en la URL llega como lista: no es el formato esperado (E67b)
    if (f.ids !== undefined && typeof f.ids !== 'string') throw new BadRequestException('Tercero inválido');
    const ids = f.ids !== undefined ? f.ids.split(',').map((x) => x.trim()).filter(Boolean) : undefined;
    if (ids?.some((x) => !esUuid(x))) throw new BadRequestException('Tercero inválido');
    if (ids && ids.length > 200) throw new BadRequestException('Hasta 200 terceros por pedido');
    return this.terceros.listar({ ...f, ids });
  }

  @Get(':id')
  @RequierePermiso('tercero.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.terceros.obtener(id);
  }

  @Post()
  @RequierePermiso('tercero.editar')
  crear(@Body(new ZodValidationPipe(esquemaAltaTercero)) d: AltaTercero) {
    return this.terceros.crear(d);
  }

  @Patch(':id')
  @RequierePermiso('tercero.editar')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaModTercero)) d: ModTercero) {
    return this.terceros.modificar(id, d);
  }

  @Put(':id/iibb')
  @RequierePermiso('tercero.editar')
  iibb(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaIibb)) d: IibbTercero) {
    return this.terceros.reemplazarIibb(id, d);
  }
}
