import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { PagosSueldosService } from '../src/sueldos/pagos.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

/** E179 (menores E165/E168): consultar o recalcular un borrador no depende del timeout de 5 s de la transacción. */
describe('sueldos: el borrador tolera lecturas y esperas largas (E179)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('una consulta y un recálculo que tardan más de 5 s terminan bien', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    await s.empleado();
    const l = await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-28' });
    expect(l.status).toBe(201);
    const pagos = app.get(PagosSueldosService);
    const original = pagos.recibosPagados.bind(pagos);
    const espia = jest.spyOn(pagos, 'recibosPagados').mockImplementation(async (tx, id) => {
      await new Promise((r) => setTimeout(r, 6000)); // como si esperara a otra consulta del mismo borrador
      return original(tx, id);
    });
    try {
      expect((await s.http.get(`/api/sueldos/liquidaciones/${l.body.id}`)).status).toBe(200);
      expect((await s.http.post(`/api/sueldos/liquidaciones/${l.body.id}/recalcular`, {})).status).toBeLessThan(300);
    } finally {
      espia.mockRestore();
    }
  }, 60000);

  it('revisión E179: una licencia del mes espera más de 5 s a un cálculo del borrador sin vencer', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const l = await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-28' });
    expect(l.status).toBe(201);
    let tomado!: () => void;
    const listo = new Promise<void>((r) => { tomado = r; });
    // Como un «Calcular» largo: tiene la liquidación bloqueada 6 s
    const calculo = prisma.$transaction(async (t) => {
      await t.$queryRaw`SELECT id FROM "Liquidacion" WHERE id = ${l.body.id}::uuid FOR UPDATE`;
      tomado();
      await new Promise((r) => setTimeout(r, 6000));
    }, { timeout: 20000 });
    await listo;
    const lic = await s.http.post('/api/sueldos/licencias', { empleadoId: e.id, tipo: 'SIN_GOCE', desde: '2026-11-10', hasta: '2026-11-10' });
    await calculo;
    expect([lic.status, lic.body.message]).toEqual([201, undefined]);
  }, 60000);
});
