import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesionConPlan } from './helpers';

describe('distribución de resultados (entrega 76)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const R = '/api/contabilidad/distribucion-resultados';

  /** Capital 1.000.000 y el resultado indicado en el ejercicio 1; `extra` son asientos adicionales del ejercicio 1. */
  async function escenario(resultado = 300000, extra: [string, number, number][][] = []) {
    const s = await sesionConPlan(app, prisma);
    const asiento = async (fecha: string, renglones: [string, number, number][]) => {
      const r = await s.http.post('/api/contabilidad/asientos', {
        fecha, descripcion: 'x',
        renglones: await Promise.all(renglones.map(async ([c, debe, haber]) => ({ cuentaContableId: await s.cuenta(c), debe: debe || undefined, haber: haber || undefined }))),
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    };
    await asiento('2026-03-01', [['1.1.01.002', 1000000, 0], ['3.1.01', 0, 1000000]]);
    if (resultado > 0) await asiento('2026-06-10', [['1.1.02.001', resultado, 0], ['4.1.01', 0, resultado]]);
    if (resultado < 0) await asiento('2026-06-10', [['5.2.01', -resultado, 0], ['1.1.01.002', 0, -resultado]]);
    for (const e of extra) await asiento('2026-07-01', e);
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: s.empresaId, numero: 1 }, include: { periodos: { orderBy: { mes: 'asc' } } } });
    const cerrar = async () => {
      for (const p of ej.periodos.slice(0, 11)) {
        const r = await s.http.post(`/api/contabilidad/periodos/${p.id}/cerrar`, {});
        if (r.status !== 200) throw new Error(JSON.stringify(r.body));
      }
      await s.http.post('/api/contabilidad/ejercicios/siguiente', {});
      const r = await s.http.post(`/api/contabilidad/ejercicios/${ej.id}/cerrar`, {});
      if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    };
    const renglones = async (asientoId: string) => {
      const a = await prisma.asiento.findUniqueOrThrow({ where: { id: asientoId }, include: { renglones: true } });
      const r: Record<string, [string, string]> = {};
      for (const x of a.renglones) r[(await prisma.cuentaContable.findUniqueOrThrow({ where: { id: x.cuentaContableId } })).codigo] = [x.debe.toString(), x.haber.toString()];
      return { asiento: a, r };
    };
    return { s, ej, cerrar, renglones };
  }

  it('previa: resultado, capital y reserva legal sugerida; requiere ejercicio cerrado y asamblea en el siguiente', async () => {
    const { s, ej, cerrar } = await escenario();
    const antes = await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`);
    expect(antes.status).toBe(400);
    expect(antes.body.message).toBe('Cierre el ejercicio antes de distribuir su resultado');
    await cerrar();
    expect((await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2026-12-31`)).body.message).toBe('La asamblea debe ser en el ejercicio siguiente al distribuido');
    const p = await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({
      resultado: '300000', perdidasAcumuladas: '0', absorcionSugerida: '0', reservaLegalSugerida: '15000', capital: '1000000', reservaLegalActual: '0', avisos: [],
    });
    expect(p.body.ejercicio).toMatchObject({ id: ej.id, numero: 1 });
    expect(p.body.cuentas.RESERVA_LEGAL).toBe(await s.cuenta('3.3.01'));
    expect(p.body.cuentas.DIVIDENDO_EFECTIVO).toBe(await s.cuenta('2.1.04.001'));
    expect(p.body.cuentas.DIVIDENDO_ACCIONES).toBe(await s.cuenta('3.1.01'));
  });

  it('tope de la reserva legal al 20% del capital', async () => {
    const { s, ej, cerrar } = await escenario(300000, [[['1.1.01.002', 195000, 0], ['3.3.01', 0, 195000]]]);
    await cerrar();
    const p = (await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`)).body;
    expect(p).toMatchObject({ reservaLegalActual: '195000', reservaLegalSugerida: '5000' });
  });

  it('pérdidas acumuladas: se sugiere absorberlas y la reserva se calcula sobre el resto', async () => {
    const { s, ej, cerrar } = await escenario(300000, [[['3.2.01', 50000, 0], ['1.1.01.002', 0, 50000]]]);
    await cerrar();
    const p = (await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`)).body;
    expect(p).toMatchObject({ perdidasAcumuladas: '50000', absorcionSugerida: '50000', reservaLegalSugerida: '12500' });
    const exceso = await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [{ destino: 'ABSORCION_PERDIDAS', importe: 60000 }, { destino: 'RESERVA_LEGAL', importe: 12500 }] });
    expect(exceso.body.message).toBe('La absorción supera las pérdidas acumuladas');
  });

  it('registrar: asiento con destinos y remanente a resultados no asignados; validaciones; anular y redistribuir', async () => {
    const { s, ej, cerrar, renglones } = await escenario();
    await cerrar();
    const base = { ejercicioId: ej.id, fecha: '2027-04-30', acta: 'Acta 12' };
    const destinos = [
      { destino: 'RESERVA_LEGAL', importe: 15000 },
      { destino: 'DIVIDENDO_EFECTIVO', importe: 100000 },
      { destino: 'HONORARIOS_DIRECTORES', importe: 20000 },
    ];
    expect((await s.http.post(R, { ...base, destinos: [...destinos, { destino: 'RESERVA_FACULTATIVA', importe: 170000 }] })).body.message).toBe('Los destinos superan el resultado a distribuir');
    const menor = await s.http.post(R, { ...base, destinos: [{ destino: 'RESERVA_LEGAL', importe: 10000 }] });
    expect(menor.status).toBe(400);
    expect(menor.body.message).toBe('La reserva legal es menor que la mínima de ley (15000)');
    const activo = await s.http.post(R, { ...base, destinos: [{ destino: 'RESERVA_FACULTATIVA', importe: 1000, cuentaContableId: await s.cuenta('1.1.01.002') }, { destino: 'RESERVA_LEGAL', importe: 15000 }] });
    expect(activo.body.message).toBe('La cuenta del destino debe ser de patrimonio neto o pasivo');
    expect((await s.http.post(R, { ...base, destinos: [{ destino: 'RESERVA_LEGAL', importe: 0 }] })).status).toBe(400);

    const r = await s.http.post(R, { ...base, destinos });
    expect(r.body.message).toBeUndefined();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ numero: 1, resultado: '300000', acta: 'Acta 12' });
    const a = await renglones(r.body.asientoId);
    expect(a.asiento.origenTipo).toBe('DISTRIBUCION_RESULTADOS');
    expect(a.asiento.fecha.toISOString().slice(0, 10)).toBe('2027-04-30');
    expect(a.r).toEqual({
      '3.2.02': ['300000', '0'], '3.3.01': ['0', '15000'], '2.1.04.001': ['0', '100000'], '2.1.04.002': ['0', '20000'], '3.2.01': ['0', '165000'],
    });
    expect((await s.http.post(R, { ...base, destinos })).body.message).toBe('El resultado del ejercicio 1 ya fue distribuido');
    const lista = (await s.http.get(R)).body;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ numero: 1, ejercicio: 1, resultado: '300000', anuladoEn: null });
    // El ejercicio distribuido no se reabre
    const reabrir = await s.http.post(`/api/contabilidad/ejercicios/${ej.id}/reabrir`, { motivo: 'error' });
    expect(reabrir.body.message).toBe('El resultado del ejercicio está distribuido: anule la distribución antes de reabrir');

    const an = await s.http.post(`${R}/${r.body.id}/anular`, { motivo: 'Error en el acta' });
    expect(an.status).toBe(200);
    expect(an.body.anuladoEn).not.toBeNull();
    const contra = await prisma.asiento.findFirstOrThrow({ where: { anulaAId: r.body.asientoId } });
    expect((await renglones(contra.id)).r['3.2.02']).toEqual(['0', '300000']);
    expect((await s.http.post(`${R}/${r.body.id}/anular`, { motivo: 'otra' })).body.message).toBe('La distribución ya está anulada');
    // Con la confirmación se acepta una reserva menor
    const otra = await s.http.post(R, { ...base, confirmarReservaMenor: true, destinos: [{ destino: 'RESERVA_LEGAL', importe: 10000 }, { destino: 'DIVIDENDO_ACCIONES', importe: 50000 }] });
    expect(otra.status).toBe(201);
    expect(otra.body.numero).toBe(2);
    expect((await renglones(otra.body.asientoId)).r).toEqual({ '3.2.02': ['300000', '0'], '3.3.01': ['0', '10000'], '3.1.01': ['0', '50000'], '3.2.01': ['0', '240000'] });
  });

  it('ejercicio con pérdida: el asiento la pasa a resultados no asignados', async () => {
    const { s, ej, cerrar, renglones } = await escenario(-100000);
    await cerrar();
    const p = (await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`)).body;
    expect(p).toMatchObject({ resultado: '-100000', reservaLegalSugerida: '0', avisos: ['No hay resultado positivo para distribuir'] });
    expect((await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [{ destino: 'DIVIDENDO_EFECTIVO', importe: 1 }] })).body.message).toBe('Con pérdida no hay destinos para distribuir');
    const r = await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [] });
    expect(r.status).toBe(201);
    expect((await renglones(r.body.asientoId)).r).toEqual({ '3.2.01': ['100000', '0'], '3.2.02': ['0', '100000'] });
  });

  it('resultado cero no se distribuye', async () => {
    const { s, ej, cerrar } = await escenario(0);
    await cerrar();
    expect((await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [] })).body.message).toBe('No hay resultado para distribuir');
  });

  it('revisión: anulada después de la asamblea, se redistribuye con la fecha real del acta', async () => {
    const { s, ej, cerrar } = await escenario();
    await cerrar();
    const r = await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [{ destino: 'RESERVA_LEGAL', importe: 15000 }] });
    await s.http.post(`${R}/${r.body.id}/anular`, { motivo: 'Error' });
    // La anulación se hizo más tarde (el 15/06)
    await prisma.asiento.updateMany({ where: { anulaAId: r.body.asientoId }, data: { fecha: new Date('2027-06-15T00:00:00Z') } });
    const p = await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`);
    expect(p.body).toMatchObject({ resultado: '300000', reservaLegalActual: '0', reservaLegalSugerida: '15000' });
    expect((await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [{ destino: 'RESERVA_LEGAL', importe: 15000 }] })).status).toBe(201);
  });

  it('revisión: una cuenta configurada de otra naturaleza se rechaza', async () => {
    const { s, ej, cerrar } = await escenario();
    await cerrar();
    await prisma.configCuenta.update({ where: { empresaId_concepto: { empresaId: s.empresaId, concepto: 'DIVIDENDOS_A_PAGAR' } }, data: { cuentaContableId: await s.cuenta('1.1.01.002') } });
    const p = await s.http.get(`${R}/previa?ejercicioId=${ej.id}&fecha=2027-04-30`);
    expect(p.status).toBe(400);
    expect(p.body.message).toBe('La cuenta configurada para DIVIDENDOS_A_PAGAR debe ser imputable y de pasivo');
  });

  it('revisión: no se distribuyen dividendos con pérdidas acumuladas sin absorber (art. 71)', async () => {
    const { s, ej, cerrar } = await escenario(300000, [[['3.2.01', 250000, 0], ['1.1.01.002', 0, 250000]]]);
    await cerrar();
    const r = await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', confirmarReservaMenor: true, destinos: [{ destino: 'DIVIDENDO_EFECTIVO', importe: 290000 }, { destino: 'RESERVA_LEGAL', importe: 2500 }] });
    expect(r.body.message).toBe('Absorba primero las pérdidas acumuladas (art. 71, ley 19.550)');
    const ok = await s.http.post(R, { ejercicioId: ej.id, fecha: '2027-04-30', destinos: [{ destino: 'ABSORCION_PERDIDAS', importe: 250000 }, { destino: 'RESERVA_LEGAL', importe: 2500 }, { destino: 'DIVIDENDO_EFECTIVO', importe: 40000 }] });
    expect(ok.status).toBe(201);
  });
});
