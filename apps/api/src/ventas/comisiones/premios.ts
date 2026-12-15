import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

export interface TramoEscala { desde: string; porcentaje: string }

/** Tramo de la escala alcanzado por las ventas del mes (el de mayor "desde" que no las supera), o null (E109). */
export function tramoEscala(escalas: TramoEscala[], ventas: Dec): TramoEscala | null {
  let elegido: TramoEscala | null = null;
  for (const t of escalas) if (ventas.gte(t.desde) && (!elegido || new D(t.desde).gt(elegido.desde))) elegido = t;
  return elegido;
}

/** Normaliza y valida los tramos: "desde" positivo y estrictamente creciente, porcentaje entre 0 y 100. */
export function validarEscalas(escalas: { desde: number; porcentaje: number }[]): TramoEscala[] {
  let anterior = 0;
  return escalas.map((t, i) => {
    if (!(t.desde > 0)) throw new BadRequestException(`Escala, tramo ${i + 1}: el monto desde debe ser mayor que cero`);
    if (t.desde <= anterior) throw new BadRequestException(`Escala, tramo ${i + 1}: los montos deben ser crecientes`);
    if (!(t.porcentaje >= 0 && t.porcentaje <= 100)) throw new BadRequestException(`Escala, tramo ${i + 1}: el porcentaje debe estar entre 0 y 100`);
    anterior = t.desde;
    return { desde: new D(t.desde).toFixed(2), porcentaje: new D(t.porcentaje).toFixed(2) };
  });
}
