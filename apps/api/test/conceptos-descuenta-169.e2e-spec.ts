import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '@prisma/client';

/** E169: la migración deja "descuenta" como booleano, con el valor con que liquidaba el cálculo. */
describe('conceptos: normalización de descuenta (E169)', () => {
  const prisma = new PrismaClient();
  /** Corre la migración sentencia por sentencia (el cliente no acepta varias en una llamada). */
  const migrar = async () => {
    const sql = readFileSync(join(__dirname, '../prisma/migrations/20270315090000_conceptos_descuenta/migration.sql'), 'utf8');
    for (const sentencia of sql.replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(sentencia);
  };
  let empresaId: string | undefined;
  let empresaId2: string | undefined;
  afterAll(async () => {
    for (const id of [empresaId, empresaId2]) {
      if (!id) continue;
      await prisma.concepto.deleteMany({ where: { empresaId: id } });
      await prisma.empresa.delete({ where: { id } });
    }
    await prisma.$disconnect();
  });

  it('el código ARCA 110000 que se había tomado de un descuenta no booleano vuelve a 150000 (pago de vacaciones)', async () => {
    const empresa = await prisma.empresa.create({ data: { razonSocial: 'Descuenta ARCA SA', cuit: `30${Date.now().toString().slice(-8)}5`, condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    empresaId2 = empresa.id;
    const alta = (codigo: string, parametros: object, codigoArca: string, tipo: 'VACACIONES' | 'FIJO' = 'VACACIONES') =>
      prisma.concepto.create({ data: { empresaId: empresa.id, codigo, nombre: codigo, clase: 'REMUNERATIVO', tipo, parametros, orden: 1, codigoArca } });
    await alta('t', { divisor: 30, descuenta: 'true' }, '110000');
    await alta('v', { divisor: 30, descuenta: true }, '110000');
    await alta('m', { divisor: 30, descuenta: 'si' }, '160000'); // código elegido a mano: no se toca
    await alta('f', { importe: 1, descuenta: 'si' }, '160000', 'FIJO'); // no es de vacaciones: no se toca
    await migrar();
    const leidos = await prisma.concepto.findMany({ where: { empresaId: empresa.id }, orderBy: { codigo: 'asc' }, select: { codigo: true, codigoArca: true, parametros: true } });
    expect(leidos.map((c) => [c.codigo, c.codigoArca, (c.parametros as { descuenta: unknown }).descuenta])).toEqual([
      ['f', '160000', 'si'], ['m', '160000', false], ['t', '150000', false], ['v', '110000', true],
    ]);
  });

  it('texto y números pasan a false; los booleanos y los conceptos sin descuenta no cambian', async () => {
    const empresa = await prisma.empresa.create({ data: { razonSocial: 'Descuenta SA', cuit: `30${Date.now().toString().slice(-8)}7`, condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    empresaId = empresa.id;
    const valores: Record<string, unknown> = { a: { divisor: 30, descuenta: true }, b: { divisor: 30, descuenta: false }, c: { divisor: 30, descuenta: 'true' }, d: { divisor: 30, descuenta: 1 }, e: { divisor: 25 } };
    for (const [codigo, parametros] of Object.entries(valores))
      await prisma.concepto.create({ data: { empresaId, codigo, nombre: codigo, clase: 'REMUNERATIVO', tipo: 'VACACIONES', parametros: parametros as object, orden: 1, codigoArca: '150000' } });
    await migrar();
    const leidos = await prisma.concepto.findMany({ where: { empresaId }, orderBy: { codigo: 'asc' }, select: { codigo: true, parametros: true } });
    expect(Object.fromEntries(leidos.map((c) => [c.codigo, c.parametros]))).toEqual({
      a: { divisor: 30, descuenta: true }, b: { divisor: 30, descuenta: false }, c: { divisor: 30, descuenta: false }, d: { divisor: 30, descuenta: false }, e: { divisor: 25 },
    });
  });
});
