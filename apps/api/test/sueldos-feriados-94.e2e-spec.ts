import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Saldo = { empleadoId: string; corresponden: number; tomados: number; periodos: { desde: string; dias: number; diasSaldo: number }[] };

describe('sueldos: feriados y vacaciones en días hábiles (E94)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-01', 1000000);
    const e = await s.empleado({ cbu: '2850590940090418135201' });
    const conv = (d: Record<string, unknown>) => s.http.put(`/api/sueldos/convenios/${s.convenio.id}`, { nombre: s.convenio.nombre, codigo: s.convenio.codigo, horasMensuales: s.convenio.horasMensuales, ...d });
    const saldo = async () => ((await s.http.get('/api/sueldos/vacaciones?anio=2026')).body as Saldo[]).find((x) => x.empleadoId === e.id)!;
    const periodo = (desde: string, hasta: string) => s.http.post('/api/sueldos/vacaciones', { empleadoId: e.id, anio: 2026, desde, hasta });
    return { ...s, e, conv, saldo, periodo };
  };

  it('alta, listado y baja de feriados', async () => {
    const x = await escenario();
    const r = await x.http.post('/api/sueldos/feriados', { fecha: '2026-12-08', descripcion: 'Inmaculada Concepción' });
    expect(r.status).toBe(201);
    const dup = await x.http.post('/api/sueldos/feriados', { fecha: '2026-12-08', descripcion: 'Otro' });
    expect([dup.status, dup.body.message]).toEqual([400, 'Ya hay un feriado cargado el 08/12/2026']);
    const sin = await x.http.post('/api/sueldos/feriados', { fecha: '2026-12-25', descripcion: '  ' });
    expect([sin.status, sin.body.message]).toEqual([400, 'Indique la descripción']);
    await x.http.post('/api/sueldos/feriados', { fecha: '2027-01-01', descripcion: 'Año nuevo' });
    expect((await x.http.get('/api/sueldos/feriados?anio=2026')).body).toEqual([{ id: r.body.id, fecha: '2026-12-08', descripcion: 'Inmaculada Concepción' }]);
    expect((await x.http.delete(`/api/sueldos/feriados/${r.body.id}`)).status).toBe(200);
    expect((await x.http.get('/api/sueldos/feriados?anio=2026')).body).toEqual([]);
    expect((await x.http.delete(`/api/sueldos/feriados/${r.body.id}`)).status).toBe(404);
    for (const fecha of ['2026-02-30', '2026-13-01']) {
      const mal = await x.http.post('/api/sueldos/feriados', { fecha, descripcion: 'Mal' });
      expect([mal.status, mal.body.message]).toEqual([400, 'Fecha inválida']);
    }
    const vac = await x.periodo('2026-02-28', '2026-02-30');
    expect([vac.status, vac.body.message]).toEqual([400, 'Fecha inválida']);
  });

  it('convenio en días hábiles con adicionales: el saldo cuenta días hábiles y el recibo paga los corridos', async () => {
    const x = await escenario();
    await x.http.post('/api/sueldos/feriados', { fecha: '2026-12-08', descripcion: 'Inmaculada Concepción' });
    expect((await x.conv({ vacacionesHabiles: true, diasVacacionesAdicionales: 3 })).status).toBe(200);
    // Un PUT sin los campos nuevos los conserva
    expect((await x.conv({})).body).toMatchObject({ vacacionesHabiles: true, diasVacacionesAdicionales: 3 });
    expect((await x.saldo()).corresponden).toBe(24);
    expect((await x.periodo('2026-12-07', '2026-12-13')).status).toBe(201);
    const s = await x.saldo();
    expect(s.tomados).toBe(4);
    expect(s.periodos.map((p) => [p.dias, p.diasSaldo])).toEqual([[7, 4]]);
    const finde = await x.periodo('2026-12-19', '2026-12-20');
    expect([finde.status, finde.body.message]).toEqual([400, 'El período no tiene días hábiles']);
    // La mensual paga los 7 días corridos
    const l = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 12, fechaPago: '2026-12-28' })).body as { id: string };
    const liq = (await x.http.get(`/api/sueldos/liquidaciones/${l.id}`)).body as { recibos: { renglones: { codigo: string; cantidad: string | null }[] }[] };
    expect(Number(liq.recibos[0].renglones.find((r) => r.codigo === '150')!.cantidad)).toBe(7);
    // De vuelta a días corridos: los nuevos períodos descuentan los corridos
    await x.conv({ vacacionesHabiles: false });
    await x.periodo('2026-12-21', '2026-12-23');
    expect((await x.saldo()).periodos.map((p) => p.diasSaldo)).toEqual([4, 3]);
  });

  it('final: adicionales en el proporcional y el período recortado al egreso cuenta días hábiles', async () => {
    const x = await escenario();
    await x.conv({ vacacionesHabiles: true, diasVacacionesAdicionales: 3 });
    // Viernes 06/11 al viernes 13/11: 8 corridos, 6 hábiles
    expect((await x.periodo('2026-11-06', '2026-11-13')).status).toBe(201);
    const r = await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-13', preavisoOtorgado: false, fechaPago: '2026-11-19' });
    expect(r.status).toBe(201);
    const liq = (await x.http.get(`/api/sueldos/liquidaciones/${r.body.id}`)).body as { recibos: { renglones: { codigo: string; cantidad: string | null }[] }[] };
    // 24 × 317 / 365 − 6
    expect(liq.recibos[0].renglones.find((y) => y.codigo === '330')!.cantidad).toBe('14.84');
  });

  it('final: un período que terminó antes del egreso descuenta lo guardado aunque después cambie el convenio', async () => {
    const x = await escenario();
    await x.conv({ vacacionesHabiles: true, diasVacacionesAdicionales: 3 });
    // Lunes 02/11 al viernes 06/11: 5 hábiles = 5 corridos; del sábado 07 al domingo 08 no hay hábiles, así que se carga 02/11 al 08/11: 7 corridos, 5 hábiles
    expect((await x.periodo('2026-11-02', '2026-11-08')).status).toBe(201);
    await x.conv({ vacacionesHabiles: false });
    const r = await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-13', preavisoOtorgado: false, fechaPago: '2026-11-19' });
    const liq = (await x.http.get(`/api/sueldos/liquidaciones/${r.body.id}`)).body as { recibos: { renglones: { codigo: string; cantidad: string | null }[] }[] };
    // 24 × 317 / 365 − 5 (lo guardado), no − 7
    expect(liq.recibos[0].renglones.find((y) => y.codigo === '330')!.cantidad).toBe('15.84');
  });
});
