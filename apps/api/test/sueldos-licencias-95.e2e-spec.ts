import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Licencia = { id: string; empleadoId: string; legajo: number; nombre: string; tipo: string; desde: string; hasta: string; dias: number; observaciones: string | null };
type Liq = { id: string; recibos: { empleadoId: string; diasTrabajados: number; totalRemunerativo: string }[] };

describe('sueldos: licencias especiales y sin goce (E95)', () => {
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
    await s.escala('Vendedor B', '2026-01', 900000);
    const e = await s.empleado();
    const licencia = (d: Record<string, unknown>) => s.http.post('/api/sueldos/licencias', { empleadoId: e.id, ...d });
    const mensual = async (mes: number) => (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes, fechaPago: `2026-${String(mes).padStart(2, '0')}-28` })).body as { id: string };
    const liq = async (id: string) => (await s.http.get(`/api/sueldos/liquidaciones/${id}`)).body as Liq;
    return { ...s, e, licencia, mensual, liq };
  };

  it('alta, listado, modificación y baja con avisos de días legales', async () => {
    const x = await escenario();
    const r = await x.licencia({ tipo: 'MATRIMONIO', desde: '2026-03-02', hasta: '2026-03-13', observaciones: 'Casamiento' });
    expect(r.status).toBe(201);
    expect(r.body.avisos).toEqual(['Supera los 10 días de la licencia por matrimonio (art. 158 LCT)']);
    const ok = await x.licencia({ tipo: 'NACIMIENTO', desde: '2026-05-04', hasta: '2026-05-05' });
    expect(ok.body.avisos).toEqual([]);
    const lista = (await x.http.get('/api/sueldos/licencias?anio=2026')).body as Licencia[];
    expect(lista.map((l) => [l.tipo, l.desde, l.hasta, l.dias, l.observaciones])).toEqual([['MATRIMONIO', '2026-03-02', '2026-03-13', 12, 'Casamiento'], ['NACIMIENTO', '2026-05-04', '2026-05-05', 2, null]]);
    expect(lista[0]).toMatchObject({ empleadoId: x.e.id, legajo: x.e.legajo, nombre: 'Pérez, Juan 1' });
    expect((await x.http.get('/api/sueldos/licencias?anio=2025')).body).toEqual([]);
    const mod = await x.http.put(`/api/sueldos/licencias/${r.body.id}`, { empleadoId: x.e.id, tipo: 'MATRIMONIO', desde: '2026-03-02', hasta: '2026-03-11' });
    expect([mod.status, mod.body.avisos]).toEqual([200, []]);
    expect(((await x.http.get(`/api/sueldos/empleados/${x.e.id}/licencias`)).body as Licencia[]).map((l) => l.dias)).toEqual([10, 2]);
    expect((await x.http.delete(`/api/sueldos/licencias/${ok.body.id}`)).status).toBe(200);
    expect((await x.http.delete(`/api/sueldos/licencias/${ok.body.id}`)).status).toBe(404);
    // Examen: 2 por examen, 10 en el año
    for (const [d, h] of [['2026-06-01', '2026-06-02'], ['2026-06-08', '2026-06-09'], ['2026-06-15', '2026-06-16'], ['2026-06-22', '2026-06-23'], ['2026-06-29', '2026-06-30']]) expect((await x.licencia({ tipo: 'EXAMEN', desde: d, hasta: h })).body.avisos).toEqual([]);
    expect((await x.licencia({ tipo: 'EXAMEN', desde: '2026-07-06', hasta: '2026-07-08' })).body.avisos).toEqual(['Supera los 2 días de la licencia por examen (art. 158 LCT)', 'Supera los 10 días de licencia por examen del año (lleva 13)']);
  });

  it('valida fechas, relación laboral y superposición con vacaciones y otras licencias', async () => {
    const x = await escenario();
    const err = async (d: Record<string, unknown>) => { const r = await x.licencia(d); return [r.status, r.body.message]; };
    expect(await err({ tipo: 'NACIMIENTO', desde: '2026-02-28', hasta: '2026-02-30' })).toEqual([400, 'Fecha inválida']);
    expect(await err({ tipo: 'NACIMIENTO', desde: '2026-03-05', hasta: '2026-03-04' })).toEqual([400, 'La fecha hasta es anterior a la fecha desde']);
    expect(await err({ tipo: 'NACIMIENTO', desde: '2021-02-27', hasta: '2021-03-01' })).toEqual([400, 'La licencia empieza antes del ingreso del empleado']);
    expect((await err({ tipo: 'OTRA', desde: '2026-03-04', hasta: '2026-03-05' }))[0]).toBe(400);
    expect((await x.licencia({ tipo: 'FALLECIMIENTO', desde: '2026-04-06', hasta: '2026-04-08' })).status).toBe(201);
    expect(await err({ tipo: 'FALLECIMIENTO_HERMANO', desde: '2026-04-08', hasta: '2026-04-08' })).toEqual([400, 'La licencia se superpone con otra del empleado (06/04/2026 al 08/04/2026)']);
    expect((await x.http.post('/api/sueldos/vacaciones', { empleadoId: x.e.id, anio: 2026, desde: '2026-10-05', hasta: '2026-10-18', liquidadoAfuera: true })).status).toBe(201);
    expect(await err({ tipo: 'SIN_GOCE', desde: '2026-10-18', hasta: '2026-10-20' })).toEqual([400, 'La licencia se superpone con vacaciones del empleado (05/10/2026 al 18/10/2026)']);
    const vac = await x.http.post('/api/sueldos/vacaciones', { empleadoId: x.e.id, anio: 2026, desde: '2026-04-01', hasta: '2026-04-06', liquidadoAfuera: true });
    expect([vac.status, vac.body.message]).toEqual([400, 'El período se superpone con una licencia del empleado (06/04/2026 al 08/04/2026)']);
  });

  it('sin goce resta días en las mensuales que toca y en el SAC; bloquea con liquidación cerrada', async () => {
    const x = await escenario();
    const mar = await x.mensual(3), abr = await x.mensual(4);
    // 27/03 al 05/04: 5 días en marzo, 5 en abril
    const r = await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-03-27', hasta: '2026-04-05' });
    expect(r.status).toBe(201);
    expect((await x.liq(mar.id)).recibos[0]).toMatchObject({ diasTrabajados: 25 });
    expect((await x.liq(abr.id)).recibos[0]).toMatchObject({ diasTrabajados: 25 });
    // Con goce no cambia nada
    await x.licencia({ tipo: 'NACIMIENTO', desde: '2026-03-10', hasta: '2026-03-11' });
    expect((await x.liq(mar.id)).recibos[0].diasTrabajados).toBe(25);
    // SAC del primer semestre: 181 − 10 días
    expect(await x.http.post(`/api/sueldos/liquidaciones/${mar.id}/cerrar`)).toMatchObject({ status: 201 });
    const sac = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'SAC', anio: 2026, mes: 6, fechaPago: '2026-06-30' })).body as { id: string };
    expect((await x.liq(sac.id)).recibos[0].diasTrabajados).toBe(171);
    // Con marzo cerrada no se toca la licencia que cae en marzo
    const mod = await x.http.put(`/api/sueldos/licencias/${r.body.id}`, { empleadoId: x.e.id, tipo: 'SIN_GOCE', desde: '2026-03-30', hasta: '2026-04-05' });
    expect([mod.status, mod.body.message]).toEqual([400, 'La liquidación mensual de 03/2026 ya está cerrada: reábrala para cargar o cambiar la licencia sin goce']);
    expect((await x.http.delete(`/api/sueldos/licencias/${r.body.id}`)).status).toBe(400);
    const nueva = await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-03-02', hasta: '2026-03-03' });
    expect(nueva.body.message).toBe('La liquidación mensual de 03/2026 ya está cerrada: reábrala para cargar o cambiar la licencia sin goce');
    // Una con goce en marzo sí se carga
    expect((await x.licencia({ tipo: 'EXAMEN', desde: '2026-03-02', hasta: '2026-03-03' })).status).toBe(201);
    // Sin goce de todo abril: 0 días, no negativo
    const todo = await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-04-06', hasta: '2026-04-30' });
    expect(todo.status).toBe(201);
    // Abril entero sin goce: no hay recibo
    expect((await x.liq(abr.id)).recibos).toEqual([]);
    // El SAC en borrador se recalcula: 181 − 35 días
    expect((await x.liq(sac.id)).recibos[0].diasTrabajados).toBe(146);
  });
  it('final: sin goce resta días del mes y del SAC proporcional', async () => {
    const x = await escenario();
    expect((await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-02-02', hasta: '2026-02-06' })).status).toBe(201);
    expect((await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-04-01', hasta: '2026-04-05' })).status).toBe(201);
    const r = await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'RENUNCIA', fechaEgreso: '2026-04-15', preavisoOtorgado: false, fechaPago: '2026-04-20' });
    expect(r.status).toBe(201);
    const liq = (await x.http.get(`/api/sueldos/liquidaciones/${r.body.id}`)).body as { recibos: { diasTrabajados: number; renglones: { codigo: string; cantidad: string | null }[] }[] };
    expect(liq.recibos[0].diasTrabajados).toBe(10);
    // 01/01 al 15/04 = 105 días − 10 sin goce
    expect(Number(liq.recibos[0].renglones.find((y) => y.codigo === '200')!.cantidad)).toBe(95);
  });
  it('egreso cargado después de una licencia sin goce que lo pasa: cuenta solo los días hasta el egreso', async () => {
    const x = await escenario();
    expect((await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-12-10', hasta: '2026-12-31' })).status).toBe(201);
    const r = await x.http.post('/api/sueldos/egresos', { empleadoId: x.e.id, causa: 'RENUNCIA', fechaEgreso: '2026-12-15', preavisoOtorgado: false, fechaPago: '2026-12-20' });
    expect(r.status).toBe(201);
    expect((await x.liq(r.body.id)).recibos[0].diasTrabajados).toBe(9);
  });

  it('las ausencias no pueden superar los días trabajados menos los sin goce', async () => {
    const x = await escenario();
    const l = await x.mensual(11);
    await x.licencia({ tipo: 'SIN_GOCE', desde: '2026-11-01', hasta: '2026-11-20' });
    const r = await x.http.put(`/api/sueldos/liquidaciones/${l.id}/novedades`, { empleadoId: x.e.id, novedades: [{ tipo: 'AUSENCIA_INJUSTIFICADA', cantidad: 15 }] });
    expect([r.status, r.body.message]).toEqual([400, 'Las ausencias (15 días) superan los días trabajados del mes (10)']);
  });
});
