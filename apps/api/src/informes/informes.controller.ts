import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { RequierePermiso } from '../auth/requiere-permiso.decorator';
import { ExportarInformesService, InformeExportable } from './exportar-informes.service';
import { InformesService } from './informes.service';

type Q = Record<string, string | undefined>;

@Controller('informes')
@RequierePermiso('informes.ver')
export class InformesController {
  constructor(private readonly informes: InformesService, private readonly exportar: ExportarInformesService) {}

  private async responder(informe: InformeExportable, q: Q, res: Response) {
    const { datos, archivo } = await this.exportar.informe(informe, q);
    if (!archivo) return datos;
    res.setHeader('Content-Type', archivo.tipo);
    res.setHeader('Content-Disposition', `attachment; filename="${archivo.nombre}"`);
    return new StreamableFile(archivo.contenido);
  }

  @Get('ventas')
  ventas(@Query() q: Q, @Res({ passthrough: true }) res: Response) {
    return this.responder('ventas', q, res);
  }

  @Get('tablero')
  tablero(@Query() q: Q) {
    return this.informes.tablero(q);
  }

  @Get('antiguedad')
  antiguedad(@Query() q: Q, @Res({ passthrough: true }) res: Response) {
    return this.responder('antiguedad', q, res);
  }

  @Get('rotacion')
  rotacion(@Query() q: Q, @Res({ passthrough: true }) res: Response) {
    return this.responder('rotacion', q, res);
  }

  @Get('margenes')
  margenes(@Query() q: Q, @Res({ passthrough: true }) res: Response) {
    return this.responder('margenes', q, res);
  }
}
