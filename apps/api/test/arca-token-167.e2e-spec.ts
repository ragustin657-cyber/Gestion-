import { AmbienteArca, PrismaClient } from '@prisma/client';
import { guardarTokenArca } from '../src/arca/config-arca.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { extender } from '../src/prisma/tenant-prisma.service';

/** E167: dos logins de WSAA a la vez guardan el ticket sin chocar con el índice único. */
describe('ticket de acceso de ARCA: guardado simultáneo (E167)', () => {
  const prisma = new PrismaClient();
  let empresaId: string | undefined;
  // E168: borra su empresa (y su ticket) al terminar, aunque falle
  afterAll(async () => {
    if (empresaId) {
      await prisma.tokenArca.deleteMany({ where: { empresaId } });
      await prisma.empresa.delete({ where: { id: empresaId } });
    }
    await prisma.$disconnect();
  });

  it('diez guardados simultáneos del mismo servicio dejan un solo ticket, el de alguno de ellos', async () => {
    const empresa = await prisma.empresa.create({ data: { razonSocial: 'Token SA', cuit: `30${Date.now().toString().slice(-8)}9`, condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    empresaId = empresa.id;
    const filtro = { ambiente: AmbienteArca.HOMOLOGACION, servicio: 'wsfe' };
    const tickets = Array.from({ length: 10 }, (_, i) => ({ token: `T${i}`, sign: `S${i}`, vence: new Date(Date.UTC(2026, 10, 7, i)) }));
    // Con el mismo cliente filtrado por empresa que usa la app
    const db = extender(prisma as PrismaService, () => empresa.id);
    const rs = await Promise.allSettled(tickets.map((t) => guardarTokenArca(db, empresa.id, filtro, t)));
    expect(rs.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason).slice(0, 120))).toEqual([]);
    const guardados = await prisma.tokenArca.findMany({ where: { empresaId: empresa.id } });
    expect(guardados).toHaveLength(1);
    expect(tickets.map((t) => t.token)).toContain(guardados[0].token);
    // Un guardado posterior reemplaza el ticket
    await guardarTokenArca(db, empresa.id, filtro, { token: 'NUEVO', sign: 'S', vence: new Date('2026-11-08T00:00:00Z') });
    expect((await prisma.tokenArca.findMany({ where: { empresaId: empresa.id } })).map((t) => t.token)).toEqual(['NUEVO']);
  });
});
