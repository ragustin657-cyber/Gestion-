import { BadRequestException } from '@nestjs/common';
import { MONEDAS_ARCA } from '@gestion/shared';

/** E135: código de ARCA de la moneda; una moneda sin código es un 400 que la nombra (antes, un 500). */
export function monedaArcaApi(codigo: string): string {
  const c = MONEDAS_ARCA[codigo];
  if (!c) throw new BadRequestException(`La moneda ${codigo} no tiene código de ARCA: no se puede informar a ARCA un comprobante en esa moneda`);
  return c;
}
