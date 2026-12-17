import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { TxEmpresa } from '../prisma/tenant-prisma.service';

/** Entrega 118: ARS y USD siempre están habilitadas; las demás, si la empresa las habilitó. */
export const SIEMPRE_HABILITADAS = ['ARS', 'USD'];

/** Código de moneda en los DTO (la habilitación se valida en el servicio con `exigirMoneda`). */
export const zMonedaCodigo = z.string({ message: 'Moneda inválida' }).trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Moneda inválida');

export async function monedaHabilitada(tx: TxEmpresa, codigo: string) {
  if (SIEMPRE_HABILITADAS.includes(codigo)) return true;
  return !!(await tx.monedaEmpresa.findFirst({ where: { monedaCodigo: codigo } }));
}

/** 400 si la moneda no está habilitada en la empresa. */
export async function exigirMoneda(tx: TxEmpresa, codigo: string | null | undefined) {
  if (!codigo) return;
  if (!(await monedaHabilitada(tx, codigo))) throw new BadRequestException(`La moneda ${codigo} no está habilitada`);
}
