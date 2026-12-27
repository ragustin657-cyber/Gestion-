import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { f572 } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 154: confirmar no deja que una presentación más vieja reemplace a una corregida. */
describe('F.572: presentación vieja sobre una corregida (E154)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('con la corrección manual de la presentación 2, confirmar la 1 la omite; la 2 o la 3 confirmadas reemplazan', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const importar = (xml: string, confirmar = false) => {
      let r = request(app.getHttpServer()).post('/api/sueldos/ganancias/f572/importar').set('Authorization', `Bearer ${s.token}`);
      if (confirmar) r = r.field('confirmar', 'true');
      return r.attach('archivos', Buffer.from(xml, 'utf8'), 'f.xml');
    };
    const ver = async () => (await s.http.get(`/api/sueldos/ganancias/f572/${e.id}/2026`)).body;
    await importar(f572({ nro: 2 }));
    const g = await ver();
    expect((await s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2026`, { datos: { ...g.datos, deducciones: [] } })).status).toBe(200);

    const vieja = await importar(f572({ nro: 1 }), true);
    expect([vieja.body.importados, vieja.body.pendientes, vieja.body.omitidos]).toEqual([[], [], [{ archivo: 'f.xml', motivo: 'Presentación 1 anterior a la 2 ya cargada' }]]);
    expect((await ver()).datos.deducciones).toEqual([]);
    // Sin confirmar, una más nueva queda pendiente; confirmada, reemplaza
    expect((await importar(f572({ nro: 3 }))).body.pendientes).toHaveLength(1);
    expect((await importar(f572({ nro: 3 }), true)).body.importados).toHaveLength(1);
    expect([(await ver()).nroPresentacion, (await ver()).datos.deducciones.length]).toEqual([3, 1]);
  });
});
