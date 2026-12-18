import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Ejecuta fn y convierte un error de unicidad (P2002) en 409 con el mensaje indicado.
 * E122: con `campos`, solo si la restricción violada incluye todos (otro duplicado se propaga al filtro global).
 */
export async function conUnicidad<T>(mensaje: string, fn: () => Promise<T>, campos?: string[]): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && (!campos || incluye(e.meta?.target, campos)))
      throw new ConflictException(mensaje);
    throw e;
  }
}

function incluye(target: unknown, campos: string[]): boolean {
  if (Array.isArray(target)) return campos.every((c) => target.includes(c));
  if (typeof target === 'string') return campos.every((c) => target.split('_').includes(c));
  return false;
}
