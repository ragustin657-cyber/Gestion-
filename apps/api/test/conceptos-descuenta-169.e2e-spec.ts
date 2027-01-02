import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';

/** E169: la migración deja "descuenta" como booleano, con el valor con que liquidaba el cálculo. */
describe('conceptos: normalización de descuenta (E169)', () => {
  const prisma = new PrismaClient();
  let empresaId: string | undefined;
  afterAll(async () => {
    if (empresaId) {
      await prisma.concepto.deleteMany({ where: { empresaId } });
      await prisma.empresa.delete({ where: { id: empresaId } });
    }
    await prisma.$disconnect();
  });

  it('texto y números pasan a false; los booleanos y los conceptos sin descuenta no cambian', async () => {
    const empresa = await prisma.empresa.create({ data: { razonSocial: 'Descuenta SA', cuit: `30${Date.now().toString().slice(-8)}7`, condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    empresaId = empresa.id;
    const valores: Record<string, unknown> = { a: { divisor: 30, descuenta: true }, b: { divisor: 30, descuenta: false }, c: { divisor: 30, descuenta: 'true' }, d: { divisor: 30, descuenta: 1 }, e: { divisor: 25 } };
    for (const [codigo, parametros] of Object.entries(valores))
      await prisma.concepto.create({ data: { empresaId, codigo, nombre: codigo, clase: 'REMUNERATIVO', tipo: 'VACACIONES', parametros: parametros as object, orden: 1, codigoArca: '150000' } });
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20270315090000_conceptos_descuenta/migration.sql'), 'utf8');
    await prisma.$executeRawUnsafe(sql);
    const leidos = await prisma.concepto.findMany({ where: { empresaId }, orderBy: { codigo: 'asc' }, select: { codigo: true, parametros: true } });
    expect(Object.fromEntries(leidos.map((c) => [c.codigo, c.parametros]))).toEqual({
      a: { divisor: 30, descuenta: true }, b: { divisor: 30, descuenta: false }, c: { divisor: 30, descuenta: false }, d: { divisor: 30, descuenta: false }, e: { divisor: 25 },
    });
  });
});
