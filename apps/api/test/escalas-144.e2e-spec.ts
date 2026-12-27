import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

describe('guardados simultáneos de escalas y márgenes por rubro (E144)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('dos PUT de escalas del mismo rubro: los dos 200 y queda uno de los dos juegos completo', async () => {
    const v = await prepararVentas(app, prisma);
    const rubro = (await v.http.post('/api/rubros-articulos', { nombre: 'Bebidas' })).body as { id: string };
    const a = { escalas: [{ desde: 12, porcentaje: 5 }, { desde: 48, porcentaje: 10 }] };
    const b = { escalas: [{ desde: 12, porcentaje: 7 }, { desde: 24, porcentaje: 8 }, { desde: 96, porcentaje: 15 }] };
    for (let i = 0; i < 4; i++) {
      const rs = await Promise.all([v.http.put(`/api/rubros-articulos/${rubro.id}/escalas`, a), v.http.put(`/api/rubros-articulos/${rubro.id}/escalas`, b)]);
      expect(rs.map((r) => r.status)).toEqual([200, 200]);
      const final = (await v.http.get(`/api/rubros-articulos/${rubro.id}/escalas`)).body as { desde: string; porcentaje: string }[];
      expect([JSON.stringify(rs[0].body), JSON.stringify(rs[1].body)]).toContain(JSON.stringify(final));
    }
  });

  it('dos PUT de márgenes por rubro de la misma lista: los dos 200 y queda uno de los dos', async () => {
    const v = await prepararVentas(app, prisma);
    const r1 = (await v.http.post('/api/rubros-articulos', { nombre: 'Bebidas' })).body as { id: string };
    const r2 = (await v.http.post('/api/rubros-articulos', { nombre: 'Panadería' })).body as { id: string };
    const lista = (await v.http.post('/api/ventas/listas', { nombre: 'Mayorista', monedaCodigo: 'ARS', base: 'COSTO', porcentaje: 30, redondeo: '1' })).body as { id: string };
    const a = { margenes: [{ rubroId: r1.id, margenPct: 20 }] };
    const b = { margenes: [{ rubroId: r1.id, margenPct: 25 }, { rubroId: r2.id, margenPct: 40 }] };
    for (let i = 0; i < 4; i++) {
      const rs = await Promise.all([v.http.put(`/api/ventas/listas/${lista.id}/margenes-rubro`, a), v.http.put(`/api/ventas/listas/${lista.id}/margenes-rubro`, b)]);
      expect(rs.map((r) => r.status)).toEqual([200, 200]);
      expect(await prisma.margenRubroLista.count({ where: { listaId: lista.id } })).toBeLessThanOrEqual(2);
      const final = (await v.http.get(`/api/ventas/listas/${lista.id}/margenes-rubro`)).body;
      expect([JSON.stringify(rs[0].body), JSON.stringify(rs[1].body)]).toContain(JSON.stringify(final));
    }
  });

  it('dos PUT de escalas del mismo artículo: los dos 200 y queda uno de los dos juegos completo (E145)', async () => {
    const v = await prepararVentas(app, prisma);
    const { articuloId } = await datosCompras(prisma, v.empresaId);
    const a = { escalas: [{ desde: 12, porcentaje: 5 }, { desde: 48, porcentaje: 10 }] };
    const b = { escalas: [{ desde: 12, porcentaje: 7 }, { desde: 24, porcentaje: 8 }, { desde: 96, porcentaje: 15 }] };
    for (let i = 0; i < 4; i++) {
      const rs = await Promise.all([v.http.put(`/api/articulos/${articuloId}/escalas`, a), v.http.put(`/api/articulos/${articuloId}/escalas`, b)]);
      expect(rs.map((r) => r.status)).toEqual([200, 200]);
      const final = (await v.http.get(`/api/articulos/${articuloId}/escalas`)).body;
      expect([JSON.stringify(rs[0].body), JSON.stringify(rs[1].body)]).toContain(JSON.stringify(final));
    }
  });

  it('escalas de un artículo inexistente: 404 (E146)', async () => {
    const v = await prepararVentas(app, prisma);
    const r = await v.http.put('/api/articulos/00000000-0000-4000-8000-000000000000/escalas', { escalas: [{ desde: 12, porcentaje: 5 }] });
    expect(r.status).toBe(404);
  });
});
