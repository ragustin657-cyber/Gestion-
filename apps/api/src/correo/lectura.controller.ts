import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';
import { Publico } from '../auth/publico.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** GIF transparente de 1×1. */
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** Píxel de confirmación de lectura (E117): público, sin datos; marca la primera lectura del mail. */
@Controller('correo/leido')
export class LecturaCorreoController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':archivo') @Publico()
  @Header('Content-Type', 'image/gif')
  @Header('Cache-Control', 'no-store')
  async pixel(@Param('archivo') archivo: string) {
    const token = /^([0-9a-f]{64})\.gif$/.exec(archivo)?.[1];
    // Un token desconocido responde igual: no se revela si existe
    if (token) await this.prisma.correoEnviado.updateMany({ where: { token, leidoEn: null }, data: { leidoEn: new Date() } }).catch(() => undefined);
    return new StreamableFile(PIXEL, { type: 'image/gif' });
  }
}
