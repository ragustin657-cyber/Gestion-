import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../comun/zod.pipe';
import { DatosFormula, esquemaActiva, esquemaFormula } from './dto';
import { FormulasService } from './formulas.service';

/** E63: fórmulas de producción. */
@Controller('produccion/formulas')
export class FormulasController {
  constructor(private readonly formulas: FormulasService) {}

  @Get() @RequierePermiso('stock.ver')
  listar() { return this.formulas.listar(); }

  @Get(':id') @RequierePermiso('stock.ver')
  obtener(@Param('id', ParseUUIDPipe) id: string) { return this.formulas.obtener(id); }

  @Post() @RequierePermiso('stock.operar')
  crear(@Body(new ZodValidationPipe(esquemaFormula)) d: DatosFormula) { return this.formulas.crear(d); }

  @Put(':id') @RequierePermiso('stock.operar')
  modificar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaFormula)) d: DatosFormula) { return this.formulas.modificar(id, d); }

  @Patch(':id/activa') @RequierePermiso('stock.operar')
  activar(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(esquemaActiva)) d: { activa: boolean }) { return this.formulas.activar(id, d.activa); }
}
