import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Renglon = { codigo: string; nombre: string; clase: string; importe: string };
type Liq = { recibos: { neto: string; totalNoRemunerativo: string; renglones: Renglon[] }[]; egreso: { causa: string; descontarPreaviso: boolean } };

describe('sueldos: final por fallecimiento, jubilación y falta de preaviso (E91)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (d: Record<string, unknown>, desde = '2026-11') => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', desde, 1000000);
    const e = await s.empleado({ cbu: '2850590940090418135201' });
    const r = await s.http.post('/api/sueldos/egresos', { empleadoId: e.id, fechaEgreso: '2026-11-15', preavisoOtorgado: false, fechaPago: '2026-11-19', ...d });
    const ver = async () => (await s.http.get(`/api/sueldos/liquidaciones/${r.body.id}`)).body as Liq;
    const cerrar = () => s.http.post(`/api/sueldos/liquidaciones/${r.body.id}/cerrar`);
    return { ...s, e, r, ver, cerrar };
  };

  it('fallecimiento: indemnización del art. 248 y asiento con la causa', async () => {
    const x = await escenario({ causa: 'FALLECIMIENTO' });
    expect(x.r.status).toBe(201);
    const v = await x.ver();
    expect(v.recibos[0].renglones.filter((r) => ['300', '310', '320'].includes(r.codigo)).map((r) => [r.codigo, r.nombre, r.importe])).toEqual([['300', 'Indemnización por fallecimiento (art. 248)', '3412395.00']]);
    expect((await x.cerrar()).status).toBe(201);
    const l = await prisma.liquidacion.findUniqueOrThrow({ where: { id: x.r.body.id } });
    expect((await prisma.asiento.findUniqueOrThrow({ where: { id: l.asientoId! } })).descripcion).toBe('Liquidación final - Pérez, Juan 1 - Fallecimiento');
  });

  it('jubilación: sin indemnización', async () => {
    const x = await escenario({ causa: 'JUBILACION' });
    const v = await x.ver();
    expect(v.recibos[0].renglones.filter((r) => ['300', '310', '320'].includes(r.codigo))).toEqual([]);
    expect((await x.cerrar()).status).toBe(201);
  });

  it('renuncia sin preaviso: descuento que reduce el gasto de indemnizaciones y no toca cargas sociales ni el no remunerativo del F.931', async () => {
    const sin = await escenario({ causa: 'RENUNCIA' });
    const vs = (await sin.ver()).recibos[0];
    await limpiarBase(prisma);
    const x = await escenario({ causa: 'RENUNCIA', descontarPreaviso: true });
    const v = await x.ver();
    expect(v.egreso.descontarPreaviso).toBe(true);
    const r = v.recibos[0];
    expect(r.renglones.find((y) => y.codigo === '350')).toMatchObject({ nombre: 'Descuento por falta de preaviso', clase: 'DESCUENTO', importe: '568732.50' });
    expect(r.neto).toBe((Number(vs.neto) - 568732.5).toFixed(2));
    expect(r.totalNoRemunerativo).toBe(vs.totalNoRemunerativo);
    expect((await x.cerrar()).status).toBe(201);
    const l = await prisma.liquidacion.findUniqueOrThrow({ where: { id: x.r.body.id } });
    const rs = await prisma.asientoRenglon.findMany({ where: { asientoId: l.asientoId! } });
    const cod = new Map((await prisma.cuentaContable.findMany({ where: { id: { in: rs.map((y) => y.cuentaContableId) } } })).map((c) => [c.id, c.codigo]));
    const saldo = (c: string) => rs.filter((y) => cod.get(y.cuentaContableId) === c).reduce((s, y) => s + Number(y.debe) - Number(y.haber), 0).toFixed(2);
    // Vacaciones no gozadas (indemnizatorias) menos el descuento
    const indemn = vs.renglones.filter((y) => Number(y.codigo) >= 300 && Number(y.codigo) < 400).reduce((s, y) => s + Number(y.importe), 0);
    expect(saldo('5.2.11')).toBe((indemn - 568732.5).toFixed(2));
    expect(rs.reduce((s, y) => s + Number(y.debe) - Number(y.haber), 0).toFixed(2)).toBe('0.00');
    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; detalle?: Record<string, string> }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect(Number(cs.detalle!.aportesSS)).toBeGreaterThan(0);
    // En el Libro de Sueldos va como descuento con su código interno
    const lsd = await x.http.get(`/api/sueldos/liquidaciones/${l.id}/lsd`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(lsd.status).toBe(200);
    expect((lsd.body as Buffer).toString('latin1').split('\r\n').some((y) => y.startsWith('03') && y.slice(13, 23).trim() === '350')).toBe(true);
  });

  it('si el descuento supera las vacaciones, la cuenta de indemnizaciones no aparece como deuda en cargas sociales', async () => {
    // Egreso en enero: casi sin vacaciones proporcionales, el descuento las supera
    const x = await escenario({ causa: 'RENUNCIA', descontarPreaviso: true, fechaEgreso: '2026-01-10', fechaPago: '2026-01-14' }, '2026-01');
    expect((await x.cerrar()).status).toBe(201);
    const filas = (await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=1')).body as { codigo: string }[];
    expect(filas.map((f) => f.codigo).filter((c) => c.startsWith('5.'))).toEqual([]);
  });

  it('el descuento por falta de preaviso solo corresponde a la renuncia', async () => {
    const x = await escenario({ causa: 'DESPIDO_SIN_CAUSA', descontarPreaviso: true });
    expect(x.r.body.message).toBe('El descuento por falta de preaviso corresponde solo a la renuncia');
    const y = await escenario({ causa: 'RENUNCIA', descontarPreaviso: true });
    const m = await y.http.put(`/api/sueldos/egresos/${y.r.body.id}`, { causa: 'MUTUO_ACUERDO', fechaEgreso: '2026-11-15', preavisoOtorgado: false, fechaPago: '2026-11-19', descontarPreaviso: true });
    expect(m.body.message).toBe('El descuento por falta de preaviso corresponde solo a la renuncia');
  });
});
