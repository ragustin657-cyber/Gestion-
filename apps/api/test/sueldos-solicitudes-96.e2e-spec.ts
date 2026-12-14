import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Solicitud = {
  id: string; empleadoId: string; legajo: number; nombre: string; clase: string; tipoLicencia: string | null; anio: number | null; desde: string; hasta: string; dias: number;
  observaciones: string | null; estado: string; solicitadoPor: string | null; solicitadoPorNombre: string | null; propia: boolean; motivoRechazo: string | null; resueltoPorNombre: string | null; vacacionPeriodoId: string | null; licenciaId: string | null;
};

describe('sueldos: solicitudes de vacaciones y licencias con aprobación (E96)', () => {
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
    const jefe = await otroUsuario(app, prisma, s.empresaId, ['sueldos.solicitar']);
    const pedir = (d: Record<string, unknown>, http = jefe.http) => http.post('/api/sueldos/solicitudes', { empleadoId: e.id, ...d });
    const err = async (r: Promise<{ status: number; body: { message: unknown } }>) => { const x = await r; return [x.status, x.body.message]; };
    return { ...s, e, jefe, pedir, err };
  };

  it('pedir, listar y validar', async () => {
    const x = await escenario();
    const v = await x.pedir({ clase: 'VACACIONES', anio: 2026, desde: '2026-06-01', hasta: '2026-06-14', observaciones: 'Viaje' });
    expect([v.status, v.body.avisos]).toEqual([201, ['Comienza fuera del período legal (1/10 al 30/4)']]);
    const l = await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'MATRIMONIO', desde: '2026-08-03', hasta: '2026-08-14' });
    expect([l.status, l.body.avisos]).toEqual([201, ['Supera los 10 días de la licencia por matrimonio (art. 158 LCT)']]);
    // Validaciones
    expect(await x.err(x.pedir({ clase: 'VACACIONES', desde: '2026-11-02', hasta: '2026-11-06' }))).toEqual([400, 'Indique el año de las vacaciones']);
    expect(await x.err(x.pedir({ clase: 'LICENCIA', desde: '2026-11-02', hasta: '2026-11-06' }))).toEqual([400, 'Indique el tipo de licencia']);
    expect(await x.err(x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-02-30', hasta: '2026-03-01' }))).toEqual([400, 'Fecha inválida']);
    expect(await x.err(x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-06-10', hasta: '2026-06-11' }))).toEqual([400, 'La solicitud se superpone con otra pendiente del empleado (01/06/2026 al 14/06/2026)']);
    expect((await x.http.post('/api/sueldos/licencias', { empleadoId: x.e.id, tipo: 'NACIMIENTO', desde: '2026-09-07', hasta: '2026-09-08' })).status).toBe(201);
    expect(await x.err(x.pedir({ clase: 'VACACIONES', anio: 2026, desde: '2026-09-08', hasta: '2026-09-20' }))).toEqual([400, 'El período se superpone con una licencia del empleado (07/09/2026 al 08/09/2026)']);
    // Listado completo (sueldos.ver) y por estado; las propias (sueldos.solicitar)
    const todas = (await x.http.get('/api/sueldos/solicitudes')).body as Solicitud[];
    expect(todas.map((s) => [s.clase, s.tipoLicencia, s.anio, s.desde, s.hasta, s.dias, s.estado])).toEqual([
      ['VACACIONES', null, 2026, '2026-06-01', '2026-06-14', 14, 'PENDIENTE'], ['LICENCIA', 'MATRIMONIO', null, '2026-08-03', '2026-08-14', 12, 'PENDIENTE'],
    ]);
    expect(todas[0]).toMatchObject({ empleadoId: x.e.id, legajo: x.e.legajo, nombre: 'Pérez, Juan 1', observaciones: 'Viaje', solicitadoPor: x.jefe.usuario.id, solicitadoPorNombre: x.jefe.usuario.nombre, propia: false });
    expect((await x.http.get('/api/sueldos/solicitudes?estado=APROBADA')).body).toEqual([]);
    expect((await x.http.get('/api/sueldos/solicitudes?estado=OTRO')).status).toBe(400);
    const mias = (await x.jefe.http.get('/api/sueldos/solicitudes/mias')).body as Solicitud[];
    expect(mias.map((s) => [s.id, s.propia])).toEqual([[v.body.id, true], [l.body.id, true]]);
    expect((await x.http.get('/api/sueldos/solicitudes/mias')).body).toEqual([]);
    // Empleados activos para pedir, con solo sueldos.solicitar
    expect((await x.jefe.http.get('/api/sueldos/solicitudes/empleados')).body).toEqual([{ id: x.e.id, legajo: x.e.legajo, apellido: 'Pérez', nombre: 'Juan 1' }]);
    // Permisos
    expect((await x.jefe.http.get('/api/sueldos/solicitudes')).status).toBe(403);
    expect((await x.jefe.http.post(`/api/sueldos/solicitudes/${v.body.id}/aprobar`)).status).toBe(403);
    const lector = await otroUsuario(app, prisma, x.empresaId, ['sueldos.ver']);
    expect((await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-12-01', hasta: '2026-12-02' }, lector.http)).status).toBe(403);
  });

  it('aprobar crea el período o la licencia; rechazar y cancelar', async () => {
    const x = await escenario();
    const oct = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 10, fechaPago: '2026-10-30' })).body as { id: string };
    const v = (await x.pedir({ clase: 'VACACIONES', anio: 2026, desde: '2026-10-05', hasta: '2026-10-18' })).body as { id: string };
    const l = (await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'SIN_GOCE', desde: '2026-11-02', hasta: '2026-11-06' })).body as { id: string };
    const r = (await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-12-01', hasta: '2026-12-02' })).body as { id: string };
    const c = (await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-12-10', hasta: '2026-12-11' })).body as { id: string };
    // Aprobar vacaciones: crea el período pagado por el sistema y recalcula la mensual en borrador
    const ap = await x.http.post(`/api/sueldos/solicitudes/${v.id}/aprobar`);
    expect([ap.status, ap.body.avisos]).toEqual([201, []]);
    const periodo = await prisma.vacacionPeriodo.findFirstOrThrow({ where: { empleadoId: x.e.id } });
    expect([periodo.anio, periodo.dias, periodo.liquidadoAfuera]).toEqual([2026, 14, false]);
    const recibo = await prisma.reciboSueldo.findFirstOrThrow({ where: { liquidacionId: oct.id }, include: { renglones: true } });
    expect(recibo.renglones.some((y) => y.codigo === '150')).toBe(true);
    // Aprobar licencia
    expect((await x.http.post(`/api/sueldos/solicitudes/${l.id}/aprobar`)).status).toBe(201);
    const lic = await prisma.licenciaEmpleado.findFirstOrThrow({ where: { empleadoId: x.e.id } });
    expect([lic.tipo, lic.dias]).toEqual(['SIN_GOCE', 5]);
    const todas = (await x.http.get('/api/sueldos/solicitudes?estado=APROBADA')).body as Solicitud[];
    expect(todas.map((s) => [s.id, s.vacacionPeriodoId, s.licenciaId])).toEqual([[v.id, periodo.id, null], [l.id, null, lic.id]]);
    expect(todas[0].resueltoPorNombre).toBeTruthy();
    // Ya resuelta
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${v.id}/aprobar`))).toEqual([400, 'La solicitud ya está resuelta']);
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${v.id}/rechazar`, { motivo: 'x' }))).toEqual([400, 'La solicitud ya está resuelta']);
    // Rechazar: motivo obligatorio
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${r.id}/rechazar`, { motivo: '  ' }))).toEqual([400, 'Indique el motivo del rechazo']);
    expect((await x.http.post(`/api/sueldos/solicitudes/${r.id}/rechazar`, { motivo: 'Cierre de año' })).status).toBe(201);
    expect(((await x.http.get('/api/sueldos/solicitudes?estado=RECHAZADA')).body as Solicitud[]).map((s) => [s.id, s.motivoRechazo])).toEqual([[r.id, 'Cierre de año']]);
    // Una rechazada no bloquea otra solicitud en las mismas fechas
    expect((await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'EXAMEN', desde: '2026-12-01', hasta: '2026-12-02' })).status).toBe(201);
    // Cancelar: solo quien la pidió
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${c.id}/cancelar`))).toEqual([400, 'Solo quien la pidió puede cancelarla']);
    expect((await x.jefe.http.post(`/api/sueldos/solicitudes/${c.id}/cancelar`)).status).toBe(201);
    expect(await x.err(x.jefe.http.post(`/api/sueldos/solicitudes/${c.id}/cancelar`))).toEqual([400, 'La solicitud ya está resuelta']);
    expect((await x.http.post('/api/sueldos/solicitudes/00000000-0000-0000-0000-000000000000/aprobar')).status).toBe(404);
  });

  it('nadie aprueba ni rechaza la propia; la aprobación respeta las liquidaciones cerradas', async () => {
    const x = await escenario();
    const propia = await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'NACIMIENTO', desde: '2026-04-06', hasta: '2026-04-07' }, x.http);
    expect(propia.status).toBe(201);
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${propia.body.id}/aprobar`))).toEqual([400, 'No puede aprobar una solicitud propia']);
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${propia.body.id}/rechazar`, { motivo: 'x' }))).toEqual([400, 'No puede rechazar una solicitud propia']);
    // Marzo se cierra entre el pedido y la aprobación: la solicitud queda pendiente
    const s = await x.pedir({ clase: 'LICENCIA', tipoLicencia: 'SIN_GOCE', desde: '2026-03-09', hasta: '2026-03-13' });
    const mar = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 3, fechaPago: '2026-03-31' })).body as { id: string };
    expect((await x.http.post(`/api/sueldos/liquidaciones/${mar.id}/cerrar`)).status).toBe(201);
    expect(await x.err(x.http.post(`/api/sueldos/solicitudes/${s.body.id}/aprobar`))).toEqual([400, 'La liquidación mensual de 03/2026 ya está cerrada: reábrala para cargar o cambiar la licencia sin goce']);
    expect(((await x.http.get('/api/sueldos/solicitudes?estado=PENDIENTE')).body as Solicitud[]).map((y) => y.id)).toContain(s.body.id);
    expect(await prisma.licenciaEmpleado.count()).toBe(0);
    // Con marzo cerrada tampoco se puede pedir
    expect(await x.err(x.pedir({ clase: 'LICENCIA', tipoLicencia: 'SIN_GOCE', desde: '2026-03-20', hasta: '2026-03-20' }))).toEqual([400, 'La liquidación mensual de 03/2026 ya está cerrada: reábrala para cargar o cambiar la licencia sin goce']);
  });
});
