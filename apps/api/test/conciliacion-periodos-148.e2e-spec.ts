import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararConciliacion } from './helpers-conciliacion';

describe('períodos de conciliación sin huecos (E148)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('el período nuevo empieza al día siguiente de la última conciliación cerrada', async () => {
    const t = await prepararConciliacion(app, prisma);
    const url = '/api/conciliacion/conciliaciones';
    const oct = (await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 })).body;
    await prisma.conciliacion.update({ where: { id: oct.id }, data: { estado: 'CERRADA' } });
    const dic = await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-12-01', hasta: '2026-12-31', saldoFinal: 0 });
    expect([dic.status, dic.body.message]).toEqual([409, 'El período debe empezar el 01/11/2026, al día siguiente de la última conciliación cerrada']);
    expect((await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-11-01', hasta: '2026-11-15', saldoFinal: 0 })).status).toBe(201);
  });

  it('la primera conciliación de la cuenta puede empezar cualquier día y otra cuenta no cuenta', async () => {
    const t = await prepararConciliacion(app, prisma);
    const url = '/api/conciliacion/conciliaciones';
    const oct = (await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 })).body;
    await prisma.conciliacion.update({ where: { id: oct.id }, data: { estado: 'CERRADA' } });
    expect((await t.http.post(url, { cuentaBancariaId: t.usd.id, desde: '2026-12-10', hasta: '2026-12-31', saldoFinal: 0 })).status).toBe(201);
  });

  it('un período anterior a la última cerrada recibe el mensaje con la fecha que corresponde (E149)', async () => {
    const t = await prepararConciliacion(app, prisma);
    const url = '/api/conciliacion/conciliaciones';
    const oct = (await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-10-01', hasta: '2026-10-31', saldoFinal: 0 })).body;
    await prisma.conciliacion.update({ where: { id: oct.id }, data: { estado: 'CERRADA' } });
    const sep = await t.http.post(url, { cuentaBancariaId: t.ars.id, desde: '2026-09-01', hasta: '2026-09-30', saldoFinal: 0 });
    expect([sep.status, sep.body.message]).toEqual([409, 'El período debe empezar el 01/11/2026, al día siguiente de la última conciliación cerrada']);
  });
});
