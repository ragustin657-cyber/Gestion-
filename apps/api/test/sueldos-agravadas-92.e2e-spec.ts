import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Renglon = { codigo: string; nombre: string; importe: string };
type Liq = { recibos: { renglones: Renglon[] }[]; egreso: { agravantes: unknown[] } };

describe('sueldos: indemnizaciones agravadas y otros importes (E92)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const base = { causa: 'DESPIDO_SIN_CAUSA', fechaEgreso: '2026-11-15', preavisoOtorgado: false, fechaPago: '2026-11-19' };
  const escenario = async (d: Record<string, unknown>) => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const r = await s.http.post('/api/sueldos/egresos', { empleadoId: e.id, ...base, ...d });
    const ver = async () => (await s.http.get(`/api/sueldos/liquidaciones/${r.body.id}`)).body as Liq;
    return { ...s, e, r, ver };
  };

  it('renglones y asiento a indemnizaciones', async () => {
    const agravantes = [{ tipo: 'MATERNIDAD_MATRIMONIO' }, { tipo: 'OTRO', descripcion: 'Acuerdo homologado', importe: 1000 }];
    const x = await escenario({ agravantes });
    expect(x.r.status).toBe(201);
    const v = await x.ver();
    expect(v.egreso.agravantes).toEqual(agravantes);
    const g = v.recibos[0].renglones.filter((r) => ['360', '361', '362'].includes(r.codigo)).map((r) => [r.codigo, r.nombre]);
    expect(g).toEqual([['360', 'Indemnización agravada (art. 182)'], ['362', 'Acuerdo homologado']]);
    const agr = v.recibos[0].renglones.filter((r) => ['360', '362'].includes(r.codigo)).reduce((s, r) => s + Number(r.importe), 0);
    expect((await x.http.post(`/api/sueldos/liquidaciones/${x.r.body.id}/cerrar`)).status).toBe(201);
    const l = await prisma.liquidacion.findUniqueOrThrow({ where: { id: x.r.body.id } });
    const rs = await prisma.asientoRenglon.findMany({ where: { asientoId: l.asientoId! } });
    const cod = new Map((await prisma.cuentaContable.findMany({ where: { id: { in: rs.map((y) => y.cuentaContableId) } } })).map((c) => [c.id, c.codigo]));
    const debe = (c: string) => rs.filter((y) => cod.get(y.cuentaContableId) === c).reduce((s, y) => s + Number(y.debe), 0);
    // Del ejemplo de la final (E20): 10810067.44 de conceptos indemnizatorios sin agravantes
    expect(debe('5.2.11').toFixed(2)).toBe((10810067.44 + agr).toFixed(2));
  });

  it('validaciones al dar de baja y al modificar', async () => {
    const x = await escenario({ causa: 'RENUNCIA', agravantes: [{ tipo: 'MATERNIDAD_MATRIMONIO' }] });
    expect(x.r.body.message).toBe('Las indemnizaciones agravadas corresponden al despido sin causa');
    await limpiarBase(prisma);
    const y = await escenario({ agravantes: [{ tipo: 'OTRO', descripcion: 'Multa', importe: 10 }] });
    expect(y.r.status).toBe(201);
    const put = (agravantes: unknown[], causa = 'DESPIDO_SIN_CAUSA') => y.http.put(`/api/sueldos/egresos/${y.r.body.id}`, { ...base, causa, agravantes });
    expect((await put([{ tipo: 'DISCRIMINATORIO', porcentaje: 40 }])).body.message).toBe('El agravamiento por despido discriminatorio va del 50 % al 100 %');
    expect((await put([{ tipo: 'DISCRIMINATORIO', porcentaje: 50 }, { tipo: 'MATERNIDAD_MATRIMONIO' }])).body.message).toBe('El despido discriminatorio no se acumula con otras indemnizaciones agravadas');
    expect((await put([{ tipo: 'MATERNIDAD_MATRIMONIO' }, { tipo: 'MATERNIDAD_MATRIMONIO' }])).body.message).toBe('Cada agravante se carga una sola vez');
    expect((await put([{ tipo: 'OTRO', descripcion: ' ', importe: 10 }])).body.message).toBe('Indique la descripción y el importe');
    expect((await put([{ tipo: 'OTRO', descripcion: 'X', importe: 0 }])).body.message).toBe('Indique la descripción y el importe');
    expect((await put([{ tipo: 'MATERNIDAD_MATRIMONIO' }], 'MUTUO_ACUERDO')).body.message).toBe('Las indemnizaciones agravadas corresponden al despido sin causa');
    const ok = await put([{ tipo: 'DISCRIMINATORIO', porcentaje: 100 }, { tipo: 'OTRO', descripcion: 'Multa', importe: 10 }]);
    expect(ok.status).toBe(200);
    expect((await y.ver()).recibos[0].renglones.filter((r) => ['361', '362'].includes(r.codigo)).map((r) => r.codigo)).toEqual(['361', '362']);
  });
});
