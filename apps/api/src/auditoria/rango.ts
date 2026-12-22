import { BadRequestException } from '@nestjs/common';

/**
 * E134: límite de un filtro «desde»/«hasta» de la auditoría en la hora argentina (UTC-3, sin horario de verano).
 * Un día solo abarca el día argentino completo; una fecha y hora sin zona se toma como argentina.
 */
export function limiteDiaAR(f: string | undefined, extremo: 'inicio' | 'fin'): Date | undefined {
  if (!f) return undefined;
  const texto = /^\d{4}-\d{2}-\d{2}$/.test(f)
    ? `${f}T${extremo === 'inicio' ? '00:00:00.000' : '23:59:59.999'}-03:00`
    : /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(f) ? `${f}-03:00` : f;
  const d = new Date(texto);
  if (!/^\d{4}-\d{2}-\d{2}/.test(f) || Number.isNaN(d.getTime())) throw new BadRequestException(`La fecha «${f}» no es válida`);
  return d;
}
