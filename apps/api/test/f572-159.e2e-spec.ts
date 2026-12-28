import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { f572 } from './helpers-ganancias';
import { prepararSueldos } from './helpers-sueldos';

/** Entrega 159: un F.572 sin número confirmado se informa como «sin número» (el número cargado sigue protegiendo el orden). */
describe('F.572 sin número: lo que se informa (E159)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('confirmado sobre una corregida queda marcado sin número, también tras corregirlo a mano; una numerada nueva lo desmarca', async () => {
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
    expect((await ver()).sinNumero).toBe(false);
    const g = await ver();
    expect((await s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2026`, { datos: { ...g.datos, deducciones: [] } })).status).toBe(200);
    await importar(sinNumero, true);
    const v = await ver();
    expect([v.nroPresentacion, v.sinNumero, 'presentacionSinNumero' in v.datos]).toEqual([5, true, false]);
    // revisión E159: ni un cliente que manda la marca la controla; la corrección a mano la conserva
    const put = await s.http.put(`/api/sueldos/ganancias/f572/${e.id}/2026`, { datos: { ...v.datos, deducciones: [], presentacionSinNumero: false } });
    expect([put.status, put.body.modificadoAMano, put.body.sinNumero]).toEqual([200, true, true]);
    await importar(f572({ nro: 6 }), true);
    expect([(await ver()).nroPresentacion, (await ver()).sinNumero]).toEqual([6, false]);
  });
});
