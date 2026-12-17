import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

/**
 * Traduce errores conocidos de Prisma a respuestas HTTP en castellano.
 * E119: un parámetro mal formado que llega hasta la consulta (fecha inválida, id que no es UUID,
 * número no numérico) responde 400 en vez de 500. Queda en el log para detectar validaciones faltantes.
 */
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger('Prisma');

  catch(e: Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientValidationError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof Prisma.PrismaClientValidationError) {
      this.log.warn(`Parámetro inválido: ${e.message.split('\n').slice(-1)[0]}`);
      return res.status(400).json({ statusCode: 400, message: 'Parámetro inválido' });
    }
    if (e.code === 'P2025')
      return res.status(404).json({ statusCode: 404, message: 'Registro no encontrado' });
    if (e.code === 'P2002')
      return res.status(409).json({ statusCode: 409, message: 'Ya existe un registro con esos datos' });
    if (e.code === 'P2003')
      return res.status(400).json({ statusCode: 400, message: 'Referencia a un registro inexistente' });
    if (e.code === 'P2023') {
      this.log.warn(`Identificador inválido: ${e.message.split('\n').slice(-1)[0]}`);
      return res.status(400).json({ statusCode: 400, message: 'Identificador inválido' });
    }
    return res.status(500).json({ statusCode: 500, message: 'Error interno' });
  }
}
