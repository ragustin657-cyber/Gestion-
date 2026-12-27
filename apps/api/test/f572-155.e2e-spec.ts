import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { f572 } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 155: sin número de presentación no se omite por orden; el mismo número sobre una corrección pide confirmar. */
describe('F.572: número de presentación ausente o repetido (E155)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('sobre la corrección manual de la 2: la 2 y una sin número piden confirmación y, confirmadas, reemplazan', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const importar = (xml: string, confirmar = false) => {
      let r = request(app.getHttpServer()).post('/api/sueldos/ganancias/f572/importar').set('Authorization', `Bearer ${s.token}`);
      if (confirmar) r = r.field('confirmar', 'true');
      return r.attach('archivos', Buffer.from(xml, 'utf8'), 'f.xml');
    };
    const ver = async () => (await s.http.get(`/api/sueldos/ganancias/f572/${e.id}/2026`)).body;
    const corregir = async () => {
      const g = await ver();
      expect((await s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2026`, { datos: { ...g.datos, deducciones: [] } })).status).toBe(200);
    };
    await importar(f572({ nro: 2 }));
    await corregir();
    expect((await importar(f572({ nro: 2 }))).body.pendientes).toHaveLength(1);
    expect((await importar(f572({ nro: 2 }), true)).body.importados).toHaveLength(1);
    expect((await ver()).datos.deducciones).toHaveLength(1);

    await corregir();
    const sinNumero = f572().replace(/<nroPresentacion>[^<]*<\/nroPresentacion>/, '');
    expect((await importar(sinNumero)).body.pendientes).toHaveLength(1);
    expect((await importar(sinNumero, true)).body.importados).toHaveLength(1);
    expect((await ver()).datos.deducciones).toHaveLength(1);
  });
});
