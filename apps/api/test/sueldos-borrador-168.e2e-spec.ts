import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { PagosSueldosService } from '../src/sueldos/pagos.service';
import { crearApp, limpiarBase } from './helpers';
import { enEspera } from './helpers-bloqueos';
import { prepararSueldos } from './helpers-sueldos';

/** E168: la consulta de un borrador lee recibos y contribuciones con la liquidación todavía bloqueada. */
describe('sueldos: consulta de un borrador con un cierre después del recálculo (E168)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('un cierre que llega mientras la consulta lee los recibos espera a que termine', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    await s.empleado();
    const l = await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-28' });
    expect(l.status).toBe(201);
    const pagos = app.get(PagosSueldosService);
    const original = pagos.recibosPagados.bind(pagos);
    let cierre: Promise<unknown> | undefined;
    let resultado: 'esperó' | 'cerró antes' | undefined;
    // recibosPagados corre después del recálculo: ahí llega un cierre con el mismo bloqueo que usa el servicio
    const espia = jest.spyOn(pagos, 'recibosPagados').mockImplementation(async (tx, id) => {
      if (!cierre) {
        let pid: number | undefined;
        cierre = enEspera(prisma.$transaction(async (t) => {
          pid = ((await t.$queryRaw`SELECT pg_backend_pid() AS pid`) as { pid: number }[])[0].pid;
          await t.$queryRaw`SELECT id FROM "Liquidacion" WHERE id = ${id}::uuid FOR UPDATE`;
          await t.liquidacion.update({ where: { id }, data: { estado: 'CERRADA' } });
        }, { timeout: 15000 }));
        let terminado = false;
        void cierre.then(() => { terminado = true; }, () => { terminado = true; });
        for (let i = 0; i < 200 && !resultado; i++) {
          await new Promise((r) => setTimeout(r, 25));
          if (terminado) resultado = 'cerró antes';
          else if (pid !== undefined) {
            const b = (await prisma.$queryRaw`SELECT cardinality(pg_blocking_pids(${pid}::int)) AS n`) as { n: number }[];
            if (Number(b[0].n) > 0) resultado = 'esperó';
          }
        }
      }
      return original(tx, id);
    });
    try {
      const r = await s.http.get(`/api/sueldos/liquidaciones/${l.body.id}`);
      await cierre;
      expect([resultado, r.status, r.body.estado]).toEqual(['esperó', 200, 'BORRADOR']);
      expect((await prisma.liquidacion.findUniqueOrThrow({ where: { id: l.body.id } })).estado).toBe('CERRADA');
    } finally {
      espia.mockRestore();
      await Promise.allSettled([cierre]);
    }
  });
});
