import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { f572 } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 156: un F.572 sin número no borra el número cargado ni se informa como «Presentación 0». */
describe('F.572 sin número de presentación (E156)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('sobre una importada sin corregir se omite como «sin número»; confirmada sobre una corregida conserva el número y la vieja se sigue omitiendo', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const importar = (xml: string, confirmar = false) => {
      let r = request(app.getHttpServer()).post('/api/sueldos/ganancias/f572/importar').set('Authorization', `Bearer ${s.token}`);
      if (confirmar) r = r.field('confirmar', 'true');
      return r.attach('archivos', Buffer.from(xml, 'utf8'), 'f.xml');
    };
    const ver = async () => (await s.http.get(`/api/sueldos/ganancias/f572/${e.id}/2026`)).body;
    const sinNumero = f572().replace(/<nroPresentacion>[^<]*<\/nroPresentacion>/, '');
    await importar(f572({ nro: 5 }));
    expect((await importar(sinNumero)).body.omitidos).toEqual([{ archivo: 'f.xml', motivo: 'Presentación sin número ya importada' }]);

    const g = await ver();
    expect((await s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2026`, { datos: { ...g.datos, deducciones: [] } })).status).toBe(200);
    expect((await importar(sinNumero, true)).body.importados).toHaveLength(1);
    expect((await ver()).nroPresentacion).toBe(5);
    expect((await importar(f572({ nro: 3 }), true)).body.omitidos).toEqual([{ archivo: 'f.xml', motivo: 'Presentación 3 ya importada' }]);
  });
});
