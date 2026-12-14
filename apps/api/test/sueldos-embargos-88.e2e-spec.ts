import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Renglon = { codigo: string; nombre: string; importe: string; embargoId: string | null };
type Liq = { errores: { empleadoId: string; mensaje: string }[]; aviso?: string; recibos: { neto: string; totalDescuentos: string; renglones: Renglon[] }[] };
type Emb = { id: string; tipo: string; expediente: string; montoTotal: string | null; retenido: string; saldo: string | null; estado: string };

const cupo = (base: number, smvm: number) => (base <= smvm ? 0 : Math.round((base - smvm) * (base <= 2 * smvm ? 0.1 : 0.2) * 100) / 100);

describe('sueldos: embargos (E88)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (opc: { concepto?: boolean; smvm?: number | null } = {}) => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-10', 1000000);
    const e = await s.empleado();
    const cuentaEmbargos = (await s.http.post('/api/plan-cuentas', { codigo: '2.1.03.090', nombre: 'Embargos judiciales a depositar', padreId: await s.cuenta('2.1.03'), imputable: true })).body.id as string;
    if (opc.concepto !== false) {
      const c = await s.http.post('/api/sueldos/conceptos', { codigo: '830', nombre: 'Embargo judicial', clase: 'DESCUENTO', tipo: 'EMBARGO', parametros: {}, orden: 830, cuentaContableId: cuentaEmbargos });
      if (c.status !== 201) throw new Error(JSON.stringify(c.body));
    }
    if (opc.smvm !== null) await s.http.put('/api/sueldos/parametros', { anio: 2026, mes: 10, baseMaximaAportes: null, detraccion: 0, salarioMinimo: opc.smvm ?? 400000 });
    const embargo = (d: Record<string, unknown>) => s.http.post(`/api/sueldos/empleados/${e.id}/embargos`, { tipo: 'COMUN', juzgado: 'Juzgado Civil 5', expediente: '123/2026', fechaOficio: '2026-09-15', desde: '2026-10', montoTotal: 100000, ...d });
    const embargos = async () => (await s.http.get(`/api/sueldos/empleados/${e.id}/embargos`)).body as Emb[];
    const liquidar = async (mes: number) => {
      const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes, fechaPago: `2026-${mes}-28` })).body as { id: string };
      const ver = async () => (await s.http.get(`/api/sueldos/liquidaciones/${l.id}`)).body as Liq;
      return { id: l.id, ver, cerrar: () => s.http.post(`/api/sueldos/liquidaciones/${l.id}/cerrar`) };
    };
    return { ...s, e, cuentaEmbargos, embargo, embargos, liquidar };
  };
  const base = (l: Liq) => Number(l.recibos[0].neto) + l.recibos[0].renglones.filter((r) => r.embargoId).reduce((a, r) => a + Number(r.importe), 0);

  it('retiene con el cupo legal, dos comunes en orden de oficio, y acredita la cuenta del concepto', async () => {
    const x = await escenario();
    const a = await x.embargo({ expediente: '200/2026', fechaOficio: '2026-09-20', montoTotal: 5000000 });
    const b = await x.embargo({ expediente: '100/2026', fechaOficio: '2026-09-01', montoTotal: 50000 });
    expect([a.status, b.status]).toEqual([201, 201]);
    const l = await x.liquidar(10);
    const v = await l.ver();
    const c = cupo(base(v), 400000);
    expect(c).toBeGreaterThan(50000);
    const emb = v.recibos[0].renglones.filter((r) => r.embargoId);
    expect(emb.map((r) => [r.codigo, r.nombre, r.importe])).toEqual([['830', 'Embargo Expte. 100/2026', '50000.00'], ['830', 'Embargo Expte. 200/2026', (c - 50000).toFixed(2)]]);
    expect((await l.cerrar()).status).toBe(201);
    const liq = await prisma.liquidacion.findFirstOrThrow({ where: { id: l.id } });
    const haber = await prisma.asientoRenglon.aggregate({ where: { asientoId: liq.asientoId!, cuentaContableId: x.cuentaEmbargos }, _sum: { haber: true } });
    expect(haber._sum.haber!.toFixed(2)).toBe(c.toFixed(2));
    const lista = await x.embargos();
    expect(lista.find((y) => y.expediente === '100/2026')).toMatchObject({ retenido: '50000.00', saldo: '0.00', estado: 'CANCELADO' });
    expect(lista.find((y) => y.expediente === '200/2026')).toMatchObject({ retenido: (c - 50000).toFixed(2), saldo: (5000000 - c + 50000).toFixed(2), estado: 'VIGENTE' });
    // El mes siguiente el cancelado no retiene y el otro toma todo el cupo
    await x.http.put('/api/sueldos/parametros', { anio: 2026, mes: 11, baseMaximaAportes: null, detraccion: 0, salarioMinimo: 400000 });
    const l2 = await x.liquidar(11);
    const v2 = await l2.ver();
    expect(v2.recibos[0].renglones.filter((r) => r.embargoId).map((r) => [r.nombre, r.importe])).toEqual([['Embargo Expte. 200/2026', cupo(base(v2), 400000).toFixed(2)]]);
    // Recalcular la misma liquidación no descuenta sus propias retenciones del saldo
    expect((await l2.ver()).recibos[0].renglones.filter((r) => r.embargoId).map((r) => r.importe)).toEqual([cupo(base(v2), 400000).toFixed(2)]);
  });

  it('alimentos por porcentaje sin el límite legal; levantado no retiene', async () => {
    const x = await escenario();
    const a = await x.embargo({ tipo: 'ALIMENTOS', montoTotal: null, porcentaje: 20, expediente: '9/2026' });
    expect(a.status).toBe(201);
    const l = await x.liquidar(10);
    const v = await l.ver();
    expect(v.recibos[0].renglones.filter((r) => r.embargoId).map((r) => r.importe)).toEqual([(Math.round(base(v) * 20) / 100).toFixed(2)]);
    expect((await x.http.post(`/api/sueldos/embargos/${a.body.id}/levantar`, { fecha: '2026-09-30' })).status).toBe(201);
    expect((await l.ver()).recibos[0].renglones.filter((r) => r.embargoId)).toEqual([]);
    expect((await x.embargos())[0]).toMatchObject({ estado: 'LEVANTADO', saldo: null });
    expect((await x.http.post(`/api/sueldos/embargos/${a.body.id}/levantar`, { fecha: '2026-09-30' })).body.message).toBe('El embargo ya está levantado');
  });

  it('validaciones, eliminar y requisitos', async () => {
    const x = await escenario({ smvm: null });
    expect((await x.embargo({ montoTotal: null })).body.message).toBe('Indique el monto total del embargo');
    expect((await x.embargo({ tipo: 'ALIMENTOS', montoTotal: null })).body.message).toBe('Indique el porcentaje o el importe mensual');
    expect((await x.embargo({ tipo: 'ALIMENTOS', montoTotal: null, porcentaje: 10, importeMensual: 1000 })).body.message).toBe('Indique el porcentaje o el importe mensual');
    expect((await x.http.delete('/api/sueldos/embargos/11111111-1111-4111-8111-111111111111')).body.message).toBe('Embargo inexistente');
    const a = await x.embargo({});
    const l = await x.liquidar(10);
    const v = await l.ver();
    expect(v.errores.map((y) => y.mensaje)).toEqual(['Falta el salario mínimo vital y móvil de 10/2026']);
    await x.http.put('/api/sueldos/parametros', { anio: 2026, mes: 10, baseMaximaAportes: null, detraccion: 0, salarioMinimo: 400000 });
    await l.ver();
    expect((await l.cerrar()).status).toBe(201);
    expect((await x.http.delete(`/api/sueldos/embargos/${a.body.id}`)).body.message).toBe('El embargo tiene retenciones: levántelo en lugar de eliminarlo');
    const b = await x.embargo({ desde: '2027-01' });
    expect((await x.http.delete(`/api/sueldos/embargos/${b.body.id}`)).status).toBe(200);
  });

  it('la cuota fija se retiene una vez por mes aunque haya SAC; el SMVM se toma del último mes que lo tiene', async () => {
    const x = await escenario();
    await x.http.put('/api/sueldos/parametros', { anio: 2026, mes: 12, baseMaximaAportes: null, detraccion: 0 });
    await x.embargo({ tipo: 'ALIMENTOS', montoTotal: null, importeMensual: 50000, expediente: '9/2026', desde: '2026-12' });
    await x.embargo({ expediente: '10/2026', desde: '2026-12', montoTotal: 9000000 });
    const m = await x.liquidar(12);
    const vm = await m.ver();
    expect(vm.errores).toEqual([]);
    expect(vm.recibos[0].renglones.filter((r) => r.embargoId).map((r) => r.nombre)).toEqual(['Embargo Expte. 9/2026', 'Embargo Expte. 10/2026']);
    expect((await m.cerrar()).status).toBe(201);
    const sac = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'SAC', anio: 2026, mes: 12, fechaPago: '2026-12-18' })).body as { id: string };
    const vs = (await x.http.get(`/api/sueldos/liquidaciones/${sac.id}`)).body as Liq;
    expect(vs.recibos[0].renglones.filter((r) => r.embargoId).map((r) => r.nombre)).toEqual(['Embargo Expte. 10/2026']);
  });

  it('dos cierres simultáneos no retienen más que el saldo', async () => {
    const x = await escenario();
    await x.http.put('/api/sueldos/parametros', { anio: 2026, mes: 11, baseMaximaAportes: null, detraccion: 0, salarioMinimo: 400000 });
    const l1 = await x.liquidar(10);
    const l2 = await x.liquidar(11);
    const e = await x.embargo({ montoTotal: 1000 });
    const rs = await Promise.all([l1.cerrar(), l2.cerrar()]);
    expect(rs.map((r) => r.status)).toEqual([201, 201]);
    const total = await prisma.reciboSueldoRenglon.aggregate({ where: { embargoId: e.body.id }, _sum: { importe: true } });
    expect(total._sum.importe!.toFixed(2)).toBe('1000.00');
  });

  it('el concepto de embargo necesita cuenta; se elimina con retenciones solo en borrador', async () => {
    const x = await escenario();
    expect((await x.http.post('/api/sueldos/conceptos', { codigo: '831', nombre: 'Embargo 2', clase: 'DESCUENTO', tipo: 'EMBARGO', parametros: {}, orden: 831 })).body.message).toBe('Indique la cuenta contable del embargo');
    const a = await x.embargo({});
    const l = await x.liquidar(10);
    expect((await l.ver()).recibos[0].renglones.some((r) => r.embargoId)).toBe(true);
    expect((await x.http.delete(`/api/sueldos/embargos/${a.body.id}`)).status).toBe(200);
    expect((await l.ver()).recibos[0].renglones.some((r) => r.embargoId)).toBe(false);
  });

  it('sin concepto de embargo avisa y no retiene', async () => {
    const x = await escenario({ concepto: false });
    await x.embargo({});
    const v = await (await x.liquidar(10)).ver();
    expect(v.aviso).toContain('Hay embargos vigentes: active un concepto de embargo');
    expect(v.recibos[0].renglones.some((r) => r.embargoId)).toBe(false);
  });
});
