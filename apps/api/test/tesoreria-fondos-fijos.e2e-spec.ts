import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

describe('fondos fijos con rendición (entrega 72)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const R = '/api/tesoreria/fondos-fijos/rendiciones';

  /** Caja central como fondo fijo de 10.000 con el efectivo cargado, y un aprobador. */
  async function preparar() {
    const t = await prepararTesoreria(app, prisma);
    const p = await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { fondoFijo: true, montoFondo: 10000 });
    expect(p.status).toBe(200);
    await t.ingresar({ efectivo: 10000 });
    const aprobador = await t.usuario(['tesoreria.ver', 'tesoreria.operar', 'tesoreria.aceptar'], null);
    const gastos = await t.cuenta('5.2.02');
    const otros = await t.cuenta('5.2.01');
    const datos = (extra: object = {}) => ({
      cajaId: t.cajaCen.id, fecha: '2026-11-15',
      renglones: [
        { fecha: '2026-11-12', cuentaContableId: gastos, concepto: 'Taxi', proveedor: 'Radio Taxi', comprobante: 'T 0001-00000123', importe: 1500 },
        { fecha: '2026-11-13', cuentaContableId: gastos, concepto: 'Correo', importe: 500 },
        { fecha: '2026-11-14', cuentaContableId: otros, concepto: 'Librería', importe: 1000 },
      ],
      ...extra,
    });
    return { ...t, aprobador, gastos, otros, datos };
  }

  it('circuito completo: borrador, presentar, aprobar con asiento y egreso, reponer y resumen del fondo', async () => {
    const t = await preparar();
    const c = await t.http.post(R, t.datos());
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ numero: 1, estado: 'BORRADOR', total: '3000' });
    expect((await t.http.post(`${R}/${c.body.id}/presentar`, {})).body.estado).toBe('PRESENTADA');
    const propia = await t.http.post(`${R}/${c.body.id}/aprobar`, {});
    expect(propia.status).toBe(400);
    expect(propia.body.message).toBe('No puede aprobar una rendición que cargó, modificó o presentó');
    const a = await t.aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    expect(a.status).toBe(201);
    expect(a.body.estado).toBe('APROBADA');
    expect(await t.asiento(a.body.asientoId)).toEqual({ '5.2.02': ['2000', '0'], '5.2.01': ['1000', '0'], '1.1.01.001': ['0', '3000'] });
    expect(await t.saldoCaja(t.cajaCen.id)).toBe(7000);
    let resumen = (await t.http.get('/api/tesoreria/fondos-fijos')).body;
    expect(resumen).toEqual([expect.objectContaining({ cajaId: t.cajaCen.id, montoFondo: '10000', saldo: '7000', pendienteReponer: '3000', diferencia: '0' })]);
    const rep = await t.http.post(`${R}/${c.body.id}/reponer`, { fecha: '2026-11-16', origen: { cuentaBancariaId: t.ars.id } });
    expect(rep.status).toBe(201);
    expect(rep.body.transferenciaId).toBeTruthy();
    expect(await t.saldoCaja(t.cajaCen.id)).toBe(10000);
    expect(await t.saldoBanco(t.ars.id)).toBe(-3000);
    resumen = (await t.http.get('/api/tesoreria/fondos-fijos')).body;
    expect(resumen[0]).toMatchObject({ saldo: '10000', pendienteReponer: '0', diferencia: '0' });
    expect((await t.http.post(`${R}/${c.body.id}/reponer`, { fecha: '2026-11-16', origen: { cuentaBancariaId: t.ars.id } })).status).toBe(400);
    const anular = await t.http.post(`${R}/${c.body.id}/anular`, { motivo: 'x' });
    expect(anular.status).toBe(400);
    expect(anular.body.message).toBe('La rendición ya fue repuesta: corrija el error con un asiento manual');
    const l = await t.http.get(`${R}?cajaId=${t.cajaCen.id}&estado=APROBADA`);
    expect(l.body.total).toBe(1);
    const d = await t.http.get(`${R}/${c.body.id}`);
    expect(d.body.renglones).toHaveLength(3);
    expect(d.body.caja).toMatchObject({ nombre: 'Caja central' });
  });

  it('validaciones: caja que no es fondo fijo, editar solo en borrador, rechazo con motivo vuelve a borrador', async () => {
    const t = await preparar();
    const otra = await t.http.post(R, t.datos({ cajaId: t.cajaRos.id }));
    expect(otra.status).toBe(400);
    expect(otra.body.message).toBe('La caja no es un fondo fijo');
    expect((await t.http.post(R, t.datos({ renglones: [] }))).status).toBe(400);
    const c = await t.http.post(R, t.datos());
    const e = await t.http.put(`${R}/${c.body.id}`, t.datos({ renglones: [{ fecha: '2026-11-12', cuentaContableId: t.gastos, concepto: 'Taxi', importe: 800 }] }));
    expect(e.status).toBe(200);
    expect(e.body.total).toBe('800');
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    expect((await t.http.put(`${R}/${c.body.id}`, t.datos())).status).toBe(400);
    expect((await t.aprobador.post(`${R}/${c.body.id}/rechazar`, {})).status).toBe(400);
    const rech = await t.aprobador.post(`${R}/${c.body.id}/rechazar`, { motivo: 'Falta el comprobante' });
    expect(rech.status).toBe(201);
    expect(rech.body).toMatchObject({ estado: 'BORRADOR', motivoRechazo: 'Falta el comprobante' });
    const sinPermiso = await t.usuario(['tesoreria.ver', 'tesoreria.operar'], null);
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    expect((await sinPermiso.post(`${R}/${c.body.id}/aprobar`, {})).status).toBe(403);
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaRos.id}`, { fondoFijo: true })).status).toBe(400);
  });

  it('aprobar sin saldo suficiente o con la caja cerrada se rechaza; anular una aprobada sin reponer revierte todo', async () => {
    const t = await preparar();
    const c = await t.http.post(R, t.datos({ renglones: [{ fecha: '2026-11-12', cuentaContableId: t.gastos, concepto: 'Gran gasto', importe: 20000 }] }));
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    const sin = await t.aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    expect(sin.status).toBe(400);
    expect(sin.body.message).toBe('Saldo insuficiente en la caja');
    const b = await t.http.post(R, t.datos());
    await t.http.post(`${R}/${b.body.id}/presentar`, {});
    const a = await t.aprobador.post(`${R}/${b.body.id}/aprobar`, {});
    expect(a.status).toBe(201);
    const an = await t.http.post(`${R}/${b.body.id}/anular`, { motivo: 'Cargada dos veces' });
    expect(an.status).toBe(201);
    expect(an.body.estado).toBe('ANULADA');
    expect(await t.saldoCaja(t.cajaCen.id)).toBe(10000);
    expect(await prisma.asiento.count({ where: { anulaAId: a.body.asientoId } })).toBe(1);
    const x = await t.http.post(R, t.datos());
    await t.http.post(`${R}/${x.body.id}/presentar`, {});
    expect((await t.http.post('/api/tesoreria/arqueos', { fecha: '2026-11-20', cajaId: t.cajaCen.id, contado: 10000, cierra: true })).status).toBe(201);
    const cerrada = await t.aprobador.post(`${R}/${x.body.id}/aprobar`, {});
    expect(cerrada.status).toBe(400);
    expect(cerrada.body.message).toBe('La caja está cerrada hasta 20/11/2026');
  });

  it('revisión: quien modificó o presentó no aprueba; borradores se anulan; la caja con rendiciones pendientes no deja de ser fondo ni se desactiva', async () => {
    const t = await preparar();
    const c = await t.http.post(R, t.datos());
    const e = await t.aprobador.put(`${R}/${c.body.id}`, t.datos({ renglones: [{ fecha: '2026-11-12', cuentaContableId: t.gastos, concepto: 'Taxi', importe: 5000 }] }));
    expect(e.status).toBe(200);
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    const editor = await t.aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    expect(editor.status).toBe(400);
    expect(editor.body.message).toBe('No puede aprobar una rendición que cargó, modificó o presentó');
    const b = await t.http.post(R, t.datos());
    await t.aprobador.post(`${R}/${b.body.id}/presentar`, {});
    const presentador = await t.aprobador.post(`${R}/${b.body.id}/aprobar`, {});
    expect(presentador.status).toBe(400);
    const sacar = await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { fondoFijo: false });
    expect(sacar.status).toBe(400);
    expect(sacar.body.message).toBe('La caja tiene rendiciones de fondo fijo pendientes');
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { activa: false })).status).toBe(400);
    for (const id of [c.body.id, b.body.id]) {
      const an = await t.http.post(`${R}/${id}/anular`, { motivo: 'Descartada' });
      expect(an.status).toBe(201);
      expect(an.body.estado).toBe('ANULADA');
      expect(an.body.asientoId).toBeNull();
    }
    expect((await t.http.patch(`/api/tesoreria/cajas/${t.cajaCen.id}`, { activa: false })).status).toBe(200);
    const inactiva = await t.http.post(R, t.datos());
    expect(inactiva.status).toBe(400);
    expect(inactiva.body.message).toBe('La caja está inactiva');
  });

  it('revisión: una rendición repuesta no se anula y el mensaje no remite a una acción inexistente', async () => {
    const t = await preparar();
    const c = await t.http.post(R, t.datos());
    await t.http.post(`${R}/${c.body.id}/presentar`, {});
    await t.aprobador.post(`${R}/${c.body.id}/aprobar`, {});
    await t.http.post(`${R}/${c.body.id}/reponer`, { fecha: '2026-11-16', origen: { cuentaBancariaId: t.ars.id } });
    const an = await t.http.post(`${R}/${c.body.id}/anular`, { motivo: 'x' });
    expect(an.status).toBe(400);
    expect(an.body.message).toBe('La rendición ya fue repuesta: corrija el error con un asiento manual');
  });
});
