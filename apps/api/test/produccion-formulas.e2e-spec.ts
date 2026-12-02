import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararStock } from './helpers-stock';

describe('producción: fórmulas (E63)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const t = await prepararStock(app, prisma);
    const producto = await t.articulo(true, 'PROD');
    const a = await t.articulo(true, 'INS-A');
    const b = await t.articulo(true, 'INS-B');
    const cuenta = await t.s.cuenta('5.2.01');
    const alta = (o: Record<string, unknown> = {}) => t.s.http.post('/api/produccion/formulas', {
      articuloId: producto.id, cantidadBase: 2, costoConversion: 5, cuentaConversionId: cuenta,
      renglones: [{ articuloId: a.id, cantidad: 4, mermaPct: 10 }, { articuloId: b.id, cantidad: 2 }], ...o,
    });
    return { ...t, producto, a, b, cuenta, alta };
  };

  it('alta, consulta, edición y activación', async () => {
    const x = await escenario();
    const f = await x.alta();
    expect(f.status).toBe(201);
    expect(f.body).toMatchObject({ articuloId: x.producto.id, cantidadBase: '2', costoConversion: '5', activa: true });
    expect(f.body.renglones.map((r: { articuloId: string; cantidad: string; mermaPct: string }) => [r.articuloId, r.cantidad, r.mermaPct])).toEqual([[x.a.id, '4', '10'], [x.b.id, '2', '0']]);
    const lista = await x.s.http.get('/api/produccion/formulas');
    expect(lista.body).toEqual([expect.objectContaining({ id: f.body.id, codigo: 'PROD' })]);
    const e = await x.s.http.put(`/api/produccion/formulas/${f.body.id}`, { articuloId: x.producto.id, cantidadBase: 1, costoConversion: 0, renglones: [{ articuloId: x.b.id, cantidad: 3 }] });
    expect(e.status).toBe(200);
    expect(e.body.renglones).toHaveLength(1);
    const d = await x.s.http.patch(`/api/produccion/formulas/${f.body.id}/activa`, { activa: false });
    expect(d.body.activa).toBe(false);
  });

  it('valida artículos, repetidos, la fórmula única y la cuenta de conversión', async () => {
    const x = await escenario();
    const sin = await x.articulo(false, 'SERV');
    expect((await x.alta({ renglones: [{ articuloId: sin.id, cantidad: 1 }] })).body.message).toBe('El artículo SERV no controla stock');
    expect((await x.alta({ renglones: [{ articuloId: x.producto.id, cantidad: 1 }] })).body.message).toBe('El producto no puede ser insumo de su propia fórmula');
    expect((await x.alta({ renglones: [{ articuloId: x.a.id, cantidad: 1 }, { articuloId: x.a.id, cantidad: 2 }] })).body.message).toBe('El insumo INS-A está repetido');
    expect((await x.alta({ cuentaConversionId: null })).body.message).toBe('Indique la cuenta del costo de conversión');
    expect((await x.alta()).status).toBe(201);
    const dup = await x.alta();
    expect([dup.status, dup.body.message]).toEqual([400, 'El producto ya tiene fórmula']);
  });

  it('el alta pide permiso para operar stock', async () => {
    const x = await escenario();
    const solo = await otroUsuario(app, prisma, x.s.empresaId, ['stock.ver']);
    expect((await solo.http.post('/api/produccion/formulas', {})).status).toBe(403);
    expect((await solo.http.get('/api/produccion/formulas')).status).toBe(200);
  });
});
