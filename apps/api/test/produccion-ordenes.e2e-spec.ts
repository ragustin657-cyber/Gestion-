import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararStock } from './helpers-stock';

describe('producción: órdenes (E63)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const texto = (t: string) => t + [...t.matchAll(/<([0-9a-f]+)>/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('');

  const escenario = async () => {
    const t = await prepararStock(app, prisma);
    const producto = await t.articulo(true, 'PROD');
    const a = await t.articulo(true, 'INS-A');
    const b = await t.articulo(true, 'INS-B');
    const cuenta = await t.s.cuenta('5.2.01');
    const f = await t.s.http.post('/api/produccion/formulas', {
      articuloId: producto.id, cantidadBase: 3, costoConversion: 5, cuentaConversionId: cuenta,
      renglones: [{ articuloId: a.id, cantidad: 4, mermaPct: 10 }, { articuloId: b.id, cantidad: 3 }],
    });
    const orden = (o: Record<string, unknown> = {}) => t.s.http.post('/api/produccion/ordenes', { articuloId: producto.id, cantidad: 10, fecha: '2026-11-05', depositoInsumosId: t.deposito.id, ...o });
    return { ...t, producto, a, b, cuenta, formula: f.body, orden };
  };

  it('alta desde la fórmula: insumos por unidad con merma, planificado y costo de conversión copiado', async () => {
    const x = await escenario();
    const o = await x.orden();
    expect(o.status).toBe(201);
    expect(o.body).toMatchObject({ numero: 1, estado: 'PENDIENTE', cantidad: '10', cantidadTerminada: '0', costoConversionUnitario: '5', cuentaConversionId: x.cuenta, depositoProductoId: x.deposito.id });
    // A: 4 × 1,1 / 3 = 1,466667 por unidad → 14,6667 planificado; B: 3 / 3 = 1 → 10
    expect(o.body.renglones.map((r: { articuloId: string; cantidadPorUnidad: string; cantidadPlanificada: string }) => [r.articuloId, r.cantidadPorUnidad, r.cantidadPlanificada])).toEqual([[x.a.id, '1.466667', '14.6667'], [x.b.id, '1', '10']]);
    // Cambiar la fórmula no afecta la orden
    await x.s.http.put(`/api/produccion/formulas/${x.formula.id}`, { articuloId: x.producto.id, cantidadBase: 1, costoConversion: 9, cuentaConversionId: x.cuenta, renglones: [{ articuloId: x.b.id, cantidad: 1 }] });
    expect((await x.s.http.get(`/api/produccion/ordenes/${o.body.id}`)).body).toMatchObject({ costoConversionUnitario: '5' });
  });

  it('insumos a mano, sin fórmula, fórmula inactiva y depósito del producto', async () => {
    const x = await escenario();
    const otro = await x.articulo(true, 'OTRO');
    const sin = await x.orden({ articuloId: otro.id });
    expect([sin.status, sin.body.message]).toEqual([400, 'El producto no tiene fórmula: indique los insumos']);
    const manual = await x.orden({ articuloId: otro.id, depositoProductoId: x.deposito2.id, renglones: [{ articuloId: x.a.id, cantidadPorUnidad: 2 }] });
    expect(manual.status).toBe(201);
    expect(manual.body).toMatchObject({ depositoProductoId: x.deposito2.id, costoConversionUnitario: '0' });
    await x.s.http.patch(`/api/produccion/formulas/${x.formula.id}/activa`, { activa: false });
    const inactiva = await x.orden();
    expect([inactiva.status, inactiva.body.message]).toEqual([400, 'La fórmula está inactiva']);
    expect((await x.orden({ renglones: [{ articuloId: x.a.id, cantidadPorUnidad: 1 }] })).status).toBe(201);
  });

  it('listado por estado, cerrar, anular y PDF', async () => {
    const x = await escenario();
    const o1 = await x.orden();
    const o2 = await x.orden();
    expect((await x.s.http.get('/api/produccion/ordenes?estado=PENDIENTE')).body).toHaveLength(2);
    const c = await x.s.http.post(`/api/produccion/ordenes/${o1.body.id}/cerrar`, { motivo: 'Se suspende' });
    expect(c.body.estado).toBe('CERRADA');
    const c2 = await x.s.http.post(`/api/produccion/ordenes/${o1.body.id}/cerrar`, { motivo: 'X' });
    expect([c2.status, c2.body.message]).toEqual([400, 'La orden está cerrada']);
    const an = await x.s.http.post(`/api/produccion/ordenes/${o2.body.id}/anular`, { motivo: 'Error' });
    expect(an.body.estado).toBe('ANULADA');
    expect((await x.s.http.get('/api/produccion/ordenes?estado=PENDIENTE')).body).toHaveLength(0);
    const pdf = await x.s.http.get(`/api/produccion/ordenes/${o1.body.id}/pdf`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (ch: Buffer) => p.push(ch)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(pdf.status).toBe(200);
    const t = texto((pdf.body as Buffer).toString('latin1'));
    expect(t).toContain('Orden de producción N° 1');
    expect(t).toContain('INS-A');
  });
});
