import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararBienes } from './helpers-bienes';

describe('bienes de uso: revalúo técnico (E85)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const b = await prepararBienes(app, prisma);
    const { bien } = await b.facturaBien({ neto: 1200000 });
    const saldoRevaluo = b.cuentaCapital;
    const revaluo = (o: object = {}) => b.http.post(`/api/bienes-uso/${bien.id}/revaluos`, { fecha: '2026-10-15', valorRevaluado: 1300000, cuentaContrapartidaId: saldoRevaluo, ...o });
    await b.generar('2026-09');
    return { b, bien, revaluo };
  };

  it('revalúo positivo: asiento contra el saldo por revalúo y amortización del nuevo residual', async () => {
    const { b, bien, revaluo } = await escenario();
    const r = await revaluo();
    expect(r.status).toBe(201);
    // residual 1.200.000 − 140.000 = 1.060.000 → diferencia 240.000
    expect(r.body).toMatchObject({ valorTotal: '1440000.00', residualContable: '1300000.00' });
    expect(r.body.mejoras).toEqual([expect.objectContaining({ tipo: 'REVALUO', descripcion: 'Revalúo técnico', importe: '240000.00' })]);
    expect(await b.saldo('1.2.01.002')).toBe('1440000.00');
    const asiento = await prisma.asiento.findFirstOrThrow({ where: { origenTipo: 'BIEN_USO_REVALUO' } });
    expect(asiento.descripcion).toBe(`Revalúo técnico del bien de uso N° ${bien.numero}`);
    // 1.300.000 en los 53 meses que quedan
    expect((await b.generar('2026-10')).total).toBe('24528.30');
  });

  it('revalúo negativo y reglas', async () => {
    const { b, bien, revaluo } = await escenario();
    expect((await revaluo({ valorRevaluado: 1060000 })).body.message).toBe('El valor revaluado es igual al residual contable');
    expect((await revaluo({ valorRevaluado: -1 })).status).toBe(400);
    expect((await revaluo({ fecha: '2026-12-01' })).body.message).toBe('El revalúo no puede ser de un mes futuro');
    const r = await revaluo({ valorRevaluado: 1000000 });
    expect(r.status).toBe(201);
    expect(r.body.valorTotal).toBe('1140000.00');
    expect(await b.saldo('1.2.01.002')).toBe('1140000.00');
    expect((await b.generar('2026-10')).total).toBe('18867.92');
    const baja = await b.http.post(`/api/bienes-uso/${bien.id}/baja`, { fecha: '2026-11-25', motivo: 'DESUSO' });
    expect(baja.status).toBe(201);
    expect([await b.saldo('1.2.01.002'), await b.saldo('1.2.02.002')]).toEqual(['0.00', '0.00']);
    // Las partes negativas (revalúo a la baja) van del otro lado, nunca con importe negativo
    expect(await prisma.asientoRenglon.count({ where: { OR: [{ debe: { lt: 0 } }, { haber: { lt: 0 } }] } })).toBe(0);
    const rubro = await b.rubro('Rodados');
    const otro = (await b.http.post('/api/bienes-uso', { origen: 'MANUAL', descripcion: 'Con residual', rubroId: rubro.id, fechaAlta: '2026-10-01', valorOrigen: 300000, valorResidual: 50000, vidaUtilMeses: 24, cuentaContrapartidaId: b.cuentaCapital })).body;
    expect((await b.http.post(`/api/bienes-uso/${otro.id}/revaluos`, { fecha: '2026-10-15', valorRevaluado: 40000, cuentaContrapartidaId: b.cuentaCapital })).body.message).toBe('El valor revaluado no puede ser menor que el valor residual del bien');
  });

  it('planilla: columna de revalúos que controla con el Mayor', async () => {
    const { b, revaluo } = await escenario();
    await revaluo();
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: b.empresaId, desde: { lte: new Date('2026-10-15') }, hasta: { gte: new Date('2026-10-15') } } });
    const p = (await b.http.get(`/api/bienes-uso/planilla?ejercicioId=${ej.id}&fecha=2026-10-31`)).body;
    expect(p.totales).toMatchObject({ altas: '1200000.00', revaluos: '240000.00', origenCierre: '1440000.00' });
    expect(p.control).toEqual({ origen: '0.00', amortizacion: '0.00' });
  });

  it('eliminar el revalúo revierte el asiento', async () => {
    const { b, bien, revaluo } = await escenario();
    const r = await revaluo();
    const del = await b.http.delete(`/api/bienes-uso/${bien.id}/mejoras/${r.body.mejoras[0].id}`);
    expect(del.status).toBe(200);
    expect(await b.saldo('1.2.01.002')).toBe('1200000.00');
  });
});
