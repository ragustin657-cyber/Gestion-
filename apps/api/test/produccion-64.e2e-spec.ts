import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPedidos } from './helpers-pedidos';

describe('producción: pulido (E64)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const e = await prepararPedidos(app, prisma);
    const producto = await e.articulo(true, 'PROD');
    const a = await e.articulo(true, 'INS-A');
    await e.inicial(a.id, 100, 10);
    const formula = (o: Record<string, unknown> = {}) => e.http.post('/api/produccion/formulas', { articuloId: producto.id, renglones: [{ articuloId: a.id, cantidad: 2 }], ...o });
    const orden = (o: Record<string, unknown> = {}) => e.http.post('/api/produccion/ordenes', { articuloId: producto.id, cantidad: 10, fecha: '2026-11-05', depositoInsumosId: e.deposito.id, ...o });
    return { ...e, producto, a, formula, orden };
  };

  it('§14 filtros inválidos del listado dan 400', async () => {
    const x = await escenario();
    await x.formula();
    await x.orden();
    expect((await x.http.get('/api/produccion/ordenes?estado=toString')).status).toBe(400);
    expect((await x.http.get('/api/produccion/ordenes?articuloId=x')).status).toBe(400);
    const ok = await x.http.get('/api/produccion/ordenes?estado=PENDIENTE');
    expect([ok.status, ok.body.length]).toEqual([200, 1]);
    expect((await x.http.get('/api/produccion/ordenes?estado=CERRADA')).body).toEqual([]);
  });

  it('§15 un insumo que no está en la orden da error', async () => {
    const x = await escenario();
    await x.formula();
    const o = (await x.orden()).body;
    const otro = await x.articulo(true, 'OTRO');
    const r = await x.http.post(`/api/produccion/ordenes/${o.id}/terminar`, { fecha: '2026-11-06', cantidad: 1, insumos: [{ articuloId: otro.id, cantidad: 1 }] });
    expect([r.status, r.body.message]).toEqual([400, 'El insumo OTRO no está en la orden']);
  });

  it('§16 decimales', async () => {
    const x = await escenario();
    const c = await x.orden({ cantidad: 1.00001, renglones: [{ articuloId: x.a.id, cantidadPorUnidad: 1 }] });
    expect([c.status, c.body.message]).toEqual([400, 'Use hasta 4 decimales']);
    const cpu = await x.orden({ renglones: [{ articuloId: x.a.id, cantidadPorUnidad: 0.0000001 }] });
    expect([cpu.status, cpu.body.message]).toEqual([400, 'Use hasta 6 decimales']);
    const f = await x.formula({ cantidadBase: 1000, renglones: [{ articuloId: x.a.id, cantidad: 0.0001 }] });
    expect([f.status, f.body.message]).toEqual([400, 'El insumo INS-A da 0 por unidad: aumente su cantidad o reduzca la cantidad base']);
  });

  it('§17 la cuenta de conversión se valida aunque el costo sea 0', async () => {
    const x = await escenario();
    const f = await x.formula({ costoConversion: 0, cuentaConversionId: '00000000-0000-4000-8000-000000000000' });
    expect([f.status, f.body.message]).toEqual([400, 'La cuenta contable debe ser imputable']);
  });

  it('§18 el motivo de cierre no lo pisa la anulación', async () => {
    const x = await escenario();
    await x.formula();
    const o = (await x.orden()).body;
    expect((await x.http.post(`/api/produccion/ordenes/${o.id}/cerrar`, { motivo: 'Fin' })).status).toBe(201);
    const an = await x.http.post(`/api/produccion/ordenes/${o.id}/anular`, { motivo: 'Error' });
    expect(an.status).toBe(201);
    expect(an.body).toMatchObject({ estado: 'ANULADA', motivoCierre: 'Fin', motivoAnulacion: 'Error' });
  });

  it('§20 dos altas simultáneas de la misma fórmula', async () => {
    const x = await escenario();
    const rs = await Promise.all([x.formula(), x.formula()]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(rs.find((r) => r.status === 400)!.body.message).toBe('El producto ya tiene fórmula');
  });
});
