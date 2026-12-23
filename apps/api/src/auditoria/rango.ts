import { BadRequestException } from '@nestjs/common';

/**
 * E134: límite de un filtro «desde»/«hasta» de la auditoría en la hora argentina (UTC-3, sin horario de verano).
 * Un día solo abarca el día argentino completo; una fecha y hora sin zona se toma como argentina.
 */
export function limiteDiaAR(f: string | undefined, extremo: 'inicio' | 'fin'): Date | undefined {
  if (!f) return undefined;
  // E135: «2026-12-22 10:00» (con espacio) es lo mismo que con «T»
  f = f.replace(/^(\d{4}-\d{2}-\d{2}) (?=\d{2}:\d{2})/, '$1T');
  const texto = /^\d{4}-\d{2}-\d{2}$/.test(f)
    ? `${f}T${extremo === 'inicio' ? '00:00:00.000' : '23:59:59.999'}-03:00`
    : /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(f) ? `${f}-03:00` : f;
  const d = new Date(texto);
  // Revisión E134: el día que quedó (en hora argentina, o en UTC si traía zona) tiene que ser el escrito: el 30/02 no se corre al 02/03
  const conZona = texto === f;
  const dia = Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() - (conZona ? 0 : 3 * 3600e3)).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}/.test(f) || Number.isNaN(d.getTime()) || (!conZona && dia !== f.slice(0, 10))) throw new BadRequestException(`La fecha «${f}» no es válida`);
  return d;
}
