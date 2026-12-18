import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { conUnicidad } from './errores';

const p2002 = (target: unknown) => new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: '6', meta: { target } });

describe('conUnicidad (E122)', () => {
  it('sin campos: cualquier P2002 da el mensaje', async () => {
    await expect(conUnicidad('Dup', () => Promise.reject(p2002(['a'])))).rejects.toThrow(new ConflictException('Dup'));
  });
  it('con campos: solo si la restricción los incluye; si no, se propaga', async () => {
    await expect(conUnicidad('Dup', () => Promise.reject(p2002(['empresaId', 'terceroId', 'tipo', 'letra', 'fce', 'puntoVenta', 'numero'])), ['terceroId', 'puntoVenta', 'numero'])).rejects.toThrow(new ConflictException('Dup'));
    await expect(conUnicidad('Dup', () => Promise.reject(p2002('ComprobanteCompra_empresaId_terceroId_tipo_letra_fce_puntoVenta_numero_key')), ['terceroId', 'puntoVenta', 'numero'])).rejects.toThrow(new ConflictException('Dup'));
    await expect(conUnicidad('Dup', () => Promise.reject(p2002(['empresaId', 'numeroInterno'])), ['terceroId', 'puntoVenta', 'numero'])).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    // Revisión E122: el número de un asiento o un documento de stock en la misma transacción no es la factura duplicada
    await expect(conUnicidad('Dup', () => Promise.reject(p2002(['empresaId', 'numero'])), ['terceroId', 'puntoVenta', 'numero'])).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  });
});
