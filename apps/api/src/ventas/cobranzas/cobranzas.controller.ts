import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { AgendaCobranzasService } from './agenda.service';
import { MailCobranzasService } from './mail.service';
import { z } from 'zod';
import { RequiereAlguno, RequierePermiso } from '../../auth/requiere-permiso.decorator';
import { ZodValidationPipe } from '../../comun/zod.pipe';
import { DatosGestion, esquemaGestion } from './dto';
import { GestionesService } from './gestiones.service';

@Controller('ventas/cobranzas')
export class CobranzasController {
  constructor(private readonly gestiones: GestionesService, private readonly agenda: AgendaCobranzasService, private readonly mail: MailCobranzasService) {}

  @Post('mail') @RequierePermiso('cobranzas.gestionar')
  masivo(@Body(new ZodValidationPipe(z.object({ terceroIds: z.array(z.string().uuid()).min(1, 'Elija al menos un cliente') }))) d: { terceroIds: string[] }) { return this.mail.masivo(d.terceroIds); }

  @Get(':terceroId/mail/previsualizar') @RequierePermiso('cobranzas.gestionar')
  previsualizar(@Param('terceroId', ParseUUIDPipe) terceroId: string) { return this.mail.previsualizar(terceroId); }

  @Post(':terceroId/mail') @RequierePermiso('cobranzas.gestionar')
  enviar(@Param('terceroId', ParseUUIDPipe) terceroId: string, @Body(new ZodValidationPipe(z.object({ asunto: z.string().max(200).nullish(), cuerpo: z.string().max(5000).nullish(), destinatario: z.string().trim().email('Email inválido').nullish().or(z.literal('')) }))) d: { asunto?: string | null; cuerpo?: string | null; destinatario?: string | null }) {
    return this.mail.enviar(terceroId, d);
  }

  @Get() @RequiereAlguno('venta.ver', 'cobranzas.gestionar')
  listar(@Query() q: { soloHoy?: string; incumplidas?: string; minDias?: string; q?: string; cobradorId?: string }) { return this.agenda.agenda(q); }

  @Get(':terceroId/resumen.pdf') @RequiereAlguno('venta.ver', 'cobranzas.gestionar')
  async resumen(@Param('terceroId', ParseUUIDPipe) terceroId: string, @Res({ passthrough: true }) res: Response) {
    const { nombre, contenido } = await this.agenda.resumenPdf(terceroId);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"` });
    return new StreamableFile(contenido);
  }

  @Get(':terceroId') @RequiereAlguno('venta.ver', 'cobranzas.gestionar')
  ficha(@Param('terceroId', ParseUUIDPipe) terceroId: string) { return this.agenda.ficha(terceroId); }

  @Post(':terceroId/gestiones') @RequierePermiso('cobranzas.gestionar')
  crear(@Param('terceroId', ParseUUIDPipe) terceroId: string, @Body(new ZodValidationPipe(esquemaGestion)) d: DatosGestion) { return this.gestiones.crear(terceroId, d); }

  @Delete('gestiones/:id') @RequierePermiso('cobranzas.gestionar')
  eliminar(@Param('id', ParseUUIDPipe) id: string) { return this.gestiones.eliminar(id); }
}
