import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesionConPlan } from './helpers';

describe('anexo de gastos por función (entrega 74)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  async function escenario() {
    const s = await sesionConPlan(app, prisma);
    const asiento = async (fecha: string, renglones: [string, number, number][]) => {
      const r = await s.http.post('/api/contabilidad/asientos', {
        fecha, descripcion: 'x', renglones: await Promise.all(renglones.map(async ([c, debe, haber]) => ({ cuentaContableId: await s.cuenta(c), debe: debe || undefined, haber: haber || undefined }))),
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    };
    return { s, asiento };
  }
  type Fila = { codigo: string; importes: Record<string, string>; total: string };
  const fila = (a: { filas: Fila[] }, codigo: string) => a.filas.find((f) => f.codigo === codigo)!;

  it('el plan modelo trae funciones por defecto y la subcuenta hereda la función del padre', async () => {
    const { s } = await escenario();
    const f = async (codigo: string) => (await prisma.cuentaContable.findFirstOrThrow({ where: { empresaId: s.empresaId, codigo } })).funcionGasto;
    expect(await f('5.1.01')).toBe('COSTO');
    expect(await f('5.2.01')).toBe('ADMINISTRACION');
    expect(await f('5.2.02')).toBe('FINANCIACION');
    expect(await f('5.2.12')).toBe('COMERCIALIZACION');
    expect(await f('4.1.01')).toBeNull();
    const padre = await s.cuenta('5.2');
    const nueva = await s.http.post('/api/plan-cuentas', { codigo: '5.2.99', nombre: 'Publicidad', padreId: padre, imputable: true });
    expect(nueva.status).toBe(201);
    expect(nueva.body.funcionGasto).toBe('ADMINISTRACION');
    const m = await s.http.patch(`/api/plan-cuentas/${nueva.body.id}`, { funcionGasto: 'COMERCIALIZACION' });
    expect(m.status).toBe(200);
    expect(m.body.funcionGasto).toBe('COMERCIALIZACION');
    const activo = await s.http.patch(`/api/plan-cuentas/${await s.cuenta('1.1.01.001')}`, { funcionGasto: 'COSTO' });
    expect(activo.status).toBe(400);
    expect(activo.body.message).toBe('Solo las cuentas de resultado negativo tienen función del gasto');
  });

  it('anexo con columnas por función, sin clasificar con aviso, recupero negativo y total igual a resultados negativos', async () => {
    const { s, asiento } = await escenario();
    await s.http.patch(`/api/plan-cuentas/${await s.cuenta('5.2.04')}`, { funcionGasto: null });
    await asiento('2026-03-01', [['5.1.01', 50000, 0], ['5.2.01', 20000, 0], ['5.2.02', 3000, 0], ['5.2.12', 7000, 0], ['5.2.04', 1000, 0], ['1.1.01.002', 0, 81000]]);
    await asiento('2026-04-01', [['1.1.01.002', 500, 0], ['5.2.01', 0, 500]]);
    const a = (await s.http.get('/api/contabilidad/estados/anexo-gastos?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(a.columnas).toEqual(['COSTO', 'ADMINISTRACION', 'COMERCIALIZACION', 'FINANCIACION', 'SIN_CLASIFICAR']);
    expect(fila(a, '5.1.01')).toMatchObject({ importes: { COSTO: '50000' }, total: '50000' });
    expect(fila(a, '5.2.01')).toMatchObject({ importes: { ADMINISTRACION: '19500' }, total: '19500' });
    expect(fila(a, '5.2.04').importes.SIN_CLASIFICAR).toBe('1000');
    expect(a.totales).toEqual({ COSTO: '50000', ADMINISTRACION: '19500', COMERCIALIZACION: '7000', FINANCIACION: '3000', SIN_CLASIFICAR: '1000' });
    expect(a.total).toBe('80500');
    expect(a.aviso).toBe('Hay 1 cuentas de gastos sin función asignada');
    const res = (await s.http.get('/api/contabilidad/estados/resultados?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(a.total).toBe(res.negativos.total);
    expect(a.control).toBe('0');
    expect((await s.http.get('/api/contabilidad/estados/anexo-gastos?formato=pdf')).headers['content-type']).toContain('application/pdf');
  });
});
