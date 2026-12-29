import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { enEspera, esperarBloqueados, pidDe } from './helpers-bloqueos';
import { prepararSueldos } from './helpers-sueldos';

/** E167: la consulta de un borrador que esperó el bloqueo de la liquidación responde con lo que encontró al conseguirlo. */
describe('sueldos: consulta de un borrador mientras otro lo cierra o lo borra (E167)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Con la liquidación bloqueada, el GET queda esperando; `mientras` corre con el bloqueo tomado y antes de soltarlo. */
  const consultaEnEspera = async (mientras: (tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0], id: string) => Promise<unknown>) => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    await s.empleado();
    const l = await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-28' });
    expect(l.status).toBe(201);
    let get: Promise<{ status: number; body: { estado?: string; message?: string; errores?: unknown[] } }> | undefined;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Liquidacion" WHERE id = ${l.body.id}::uuid FOR UPDATE`;
        get = enEspera(s.http.get(`/api/sueldos/liquidaciones/${l.body.id}`));
        await esperarBloqueados(prisma, await pidDe(tx), 1, () => 'La consulta nunca esperó el bloqueo de la liquidación');
        await mientras(tx, l.body.id);
      }, { timeout: 15000 });
    } catch (e) {
      await Promise.allSettled([get]);
      throw e;
    }
    return get!;
  };

  it('si el borrador se cerró mientras esperaba, la consulta lo muestra cerrado', async () => {
    const r = await consultaEnEspera((tx, id) => tx.liquidacion.update({ where: { id }, data: { estado: 'CERRADA' } }));
    expect([r.status, r.body.estado, r.body.errores]).toEqual([200, 'CERRADA', []]);
  });

  it('si el borrador se borró mientras esperaba, la consulta da 404 con el mensaje de la liquidación', async () => {
    const r = await consultaEnEspera(async (tx, id) => {
      await tx.reciboSueldoRenglon.deleteMany({ where: { recibo: { liquidacionId: id } } });
      await tx.reciboSueldo.deleteMany({ where: { liquidacionId: id } });
      await tx.liquidacion.delete({ where: { id } });
    });
    expect([r.status, r.body.message]).toEqual([404, 'Liquidación inexistente']);
  });
});
