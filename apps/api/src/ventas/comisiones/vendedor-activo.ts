import { BadRequestException } from '@nestjs/common';
import type { TxEmpresa } from '../../prisma/tenant-prisma.service';

/** Vendedor existente y activo, o 400 `Vendedor inválido` (E24 §4); inactivo, 400 con su nombre (E130). */
export async function vendedorActivo(tx: TxEmpresa, id: string, sugerencia = 'elija otro o deje el vendedor vacío') {
  const v = await tx.vendedor.findUnique({ where: { id } });
  if (!v) throw new BadRequestException('Vendedor inválido');
  // E130: el vendedor existe pero quedó inactivo (p. ej. el habitual del cliente): se dice cuál y qué hacer
  if (!v.activo) throw new BadRequestException(`El vendedor ${v.nombre} está inactivo: ${sugerencia}`);
  return v;
}
