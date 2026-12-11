import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesionConPlan } from './helpers';

describe('evolución del patrimonio neto y flujo de efectivo (entrega 73)', () => {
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
    const asiento = async (fecha: string, descripcion: string, renglones: [string, number, number][]) => {
      const r = await s.http.post('/api/contabilidad/asientos', {
        fecha, descripcion, renglones: await Promise.all(renglones.map(async ([c, debe, haber]) => ({ cuentaContableId: await s.cuenta(c), debe: debe || undefined, haber: haber || undefined }))),
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    };
    await asiento('2026-03-01', 'Aporte de capital', [['1.1.01.002', 1000000, 0], ['3.1.01', 0, 1000000]]);
    await asiento('2026-06-10', 'Venta a crédito', [['1.1.02.001', 300000, 0], ['4.1.01', 0, 300000]]);
    await asiento('2026-09-15', 'Gasto pagado', [['5.2.01', 100000, 0], ['1.1.01.002', 0, 100000]]);
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: s.empresaId, numero: 1 }, include: { periodos: { orderBy: { mes: 'asc' } } } });
    const cerrarEjercicio = async () => {
      for (const p of ej.periodos.slice(0, 11)) await s.http.post(`/api/contabilidad/periodos/${p.id}/cerrar`, {});
      await s.http.post('/api/contabilidad/ejercicios/siguiente', {});
      const r = await s.http.post(`/api/contabilidad/ejercicios/${ej.id}/cerrar`, {});
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    };
    return { s, asiento, cerrarEjercicio };
  }
  type Pn = { columnas: { clave: string; codigo: string | null }[]; filas: { concepto: string; importes: Record<string, string>; total: string }[]; control: string };
  const col = (e: Pn, codigo: string | null) => e.columnas.find((c) => c.codigo === codigo)!.clave;
  const filaPn = (e: Pn, concepto: string) => e.filas.find((f) => f.concepto.includes(concepto))!;

  it('EEPN: inicio, aporte como renglón, resultado del período y cierre que cuadra con la situación; igual tras el cierre', async () => {
    const { s, cerrarEjercicio } = await escenario();
    const e: Pn = (await s.http.get('/api/contabilidad/estados/evolucion-pn?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(filaPn(e, 'Saldos al inicio').total).toBe('0');
    expect(filaPn(e, 'Aporte de capital').importes[col(e, '3.1.01')]).toBe('1000000');
    expect(filaPn(e, 'Resultado del período').importes.RESULTADO).toBe('200000');
    const cierre = filaPn(e, 'Saldos al cierre');
    expect(cierre.importes[col(e, '3.1.01')]).toBe('1000000');
    expect(cierre.total).toBe('1200000');
    expect(e.control).toBe('0');
    await cerrarEjercicio();
    const d: Pn = (await s.http.get('/api/contabilidad/estados/evolucion-pn?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(filaPn(d, 'Saldos al cierre').total).toBe('1200000');
    expect(filaPn(d, 'Resultado del período').importes.RESULTADO).toBe('200000');
    expect(d.control).toBe('0');
    const n: Pn = (await s.http.get('/api/contabilidad/estados/evolucion-pn?desde=2027-01-01&hasta=2027-01-31')).body;
    const ini = filaPn(n, 'Saldos al inicio');
    expect(ini.importes[col(n, '3.1.01')]).toBe('1000000');
    expect(ini.importes[col(n, '3.2.02')]).toBe('200000');
    expect(ini.total).toBe('1200000');
    expect(n.control).toBe('0');
    expect((await s.http.get('/api/contabilidad/estados/evolucion-pn?desde=2026-01-01&hasta=2026-12-31&formato=pdf')).headers['content-type']).toContain('application/pdf');
  });

  it('EFE: financiación por el aporte, operativas por el gasto, cierre igual al saldo de caja y bancos', async () => {
    const { s } = await escenario();
    const f = (await s.http.get('/api/contabilidad/estados/flujo-efectivo?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(f.efectivoInicio).toBe('0');
    expect(f.financiacion).toMatchObject({ total: '1000000', filas: [{ codigo: '3.1.01', importe: '1000000' }] });
    expect(f.operativas).toMatchObject({ total: '-100000', filas: [{ codigo: '5.2.01', importe: '-100000' }] });
    expect(f.inversion.total).toBe('0');
    expect(f.variacion).toBe('900000');
    expect(f.efectivoCierre).toBe('900000');
    expect(f.control).toBe('0');
    const p = (await s.http.get('/api/contabilidad/estados/flujo-efectivo?desde=2026-07-01&hasta=2026-12-31')).body;
    expect(p.efectivoInicio).toBe('1000000');
    expect(p.variacion).toBe('-100000');
    expect((await s.http.get('/api/contabilidad/estados/flujo-efectivo?formato=pdf')).headers['content-type']).toContain('application/pdf');
  });

  it('EFE: cobro con retención se atribuye entero a créditos; compra de un bien de uso es inversión; rubros agrupados a nivel 3', async () => {
    const { s, asiento } = await escenario();
    await asiento('2026-10-01', 'Cobro', [['1.1.01.001', 280000, 0], ['1.1.03.004', 20000, 0], ['1.1.02.001', 0, 300000]]);
    await asiento('2026-10-05', 'Compra rodado', [['1.2.01.002', 50000, 0], ['1.1.01.002', 0, 50000]]);
    await asiento('2026-10-06', 'Depósito', [['1.1.01.002', 10000, 0], ['1.1.01.001', 0, 10000]]);
    const f = (await s.http.get('/api/contabilidad/estados/flujo-efectivo?desde=2026-01-01&hasta=2026-12-31')).body;
    expect(f.operativas.filas).toEqual(expect.arrayContaining([{ codigo: '1.1.02', nombre: expect.any(String), importe: '280000' }]));
    expect(f.operativas.filas.some((x: { codigo: string }) => x.codigo.startsWith('1.1.03'))).toBe(false);
    expect(f.inversion).toMatchObject({ total: '-50000', filas: [{ codigo: '1.2.01', importe: '-50000' }] });
    expect(f.efectivoCierre).toBe('1130000');
    expect(f.control).toBe('0');
  });

  it('errores: rubro de efectivo inexistente y rango en dos ejercicios', async () => {
    const { s } = await escenario();
    const r = await s.http.get('/api/contabilidad/estados/flujo-efectivo?rubroEfectivo=9.9');
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('Rubro de efectivo inexistente');
    await s.http.post('/api/contabilidad/ejercicios/siguiente', {});
    const x = await s.http.get('/api/contabilidad/estados/evolucion-pn?desde=2026-06-01&hasta=2027-02-01');
    expect(x.status).toBe(400);
  });
});
