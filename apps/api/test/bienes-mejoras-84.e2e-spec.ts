import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararBienes } from './helpers-bienes';

describe('bienes de uso: mejoras (E84)', () => {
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
    const proveedores = b.cuentaCapital;
    const mejora = (o: object = {}) => b.http.post(`/api/bienes-uso/${bien.id}/mejoras`, { fecha: '2026-10-20', descripcion: 'Motor nuevo', importe: 300000, mesesAdicionales: 12, cuentaContrapartidaId: proveedores, ...o });
    return { b, bien, mejora, proveedores };
  };

  it('suma valor, extiende la vida útil y cambia la amortización desde su mes', async () => {
    const { b, bien, mejora } = await escenario();
    expect((await mejora()).body.message).toBe('Genere primero la amortización de 09/2026');
    await b.generar('2026-09');
    const r = await mejora();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ valorTotal: '1500000.00', residualContable: '1360000.00', finVida: '2032-02' });
    expect(r.body.mejoras).toEqual([expect.objectContaining({ fecha: '2026-10-20', descripcion: 'Motor nuevo', importe: '300000.00', mesesAdicionales: 12 })]);
    // Asiento: cuenta del rubro contra la contrapartida
    expect(await b.saldo('1.2.01.002')).toBe('1500000.00');
    // (1.500.000 − 140.000) / 65
    expect((await b.generar('2026-10')).total).toBe('20923.08');
    const lista = (await b.http.get('/api/bienes-uso')).body.find((x: { id: string }) => x.id === bien.id);
    expect(lista).toMatchObject({ valorTotal: '1500000.00' });
  });

  it('reglas: orden, amortizaciones posteriores, vida agotada, contrapartida y baja', async () => {
    const { b, bien, mejora } = await escenario();
    await b.generar('2026-10');
    expect((await mejora()).body.message).toBe('El bien tiene amortizaciones desde 10/2026: anúlelas primero');
    expect((await mejora({ fecha: '2026-02-01' })).body.message).toBe('La mejora no puede ser anterior al alta');
    expect((await mejora({ fecha: '2026-11-03', cuentaContrapartidaId: (await b.cuenta('1.2.01.002')) })).body.message).toBe('La contrapartida no puede ser la cuenta del rubro');
    expect((await mejora({ fecha: '2026-11-03', importe: 0 })).status).toBe(400);
    expect((await mejora({ fecha: '2026-11-03' })).status).toBe(201);
    // Con mejoras no se cambian los valores del bien
    expect((await b.http.put(`/api/bienes-uso/${bien.id}`, { valorResidual: 10 })).body.message).toBe('El bien ya tiene amortizaciones: anúlelas para modificarlo');
    // La baja da de baja el valor total
    const baja = await b.http.post(`/api/bienes-uso/${bien.id}/baja`, { fecha: '2026-11-25', motivo: 'DESUSO' });
    expect(baja.status).toBe(201);
    expect(await b.saldo('1.2.01.002')).toBe('0.00');
    expect((await mejora({ fecha: '2026-11-26' })).body.message).toBe('El bien está dado de baja');
  });

  it('vida útil agotada: la mejora tiene que extenderla', async () => {
    const b = await prepararBienes(app, prisma);
    const { bien } = await b.facturaBien({ neto: 1200, bien: { descripcion: 'Silla', vidaUtilMeses: 3 } });
    await b.generar('2026-10');
    const proveedores = b.cuentaCapital;
    const r = await b.http.post(`/api/bienes-uso/${bien.id}/mejoras`, { fecha: '2026-11-03', descripcion: 'Tapizado', importe: 600, mesesAdicionales: 0, cuentaContrapartidaId: proveedores });
    expect(r.body.message).toBe('El bien ya terminó su vida útil: indique los meses que extiende la mejora');
    const ok = await b.http.post(`/api/bienes-uso/${bien.id}/mejoras`, { fecha: '2026-11-03', descripcion: 'Tapizado', importe: 600, mesesAdicionales: 6, cuentaContrapartidaId: proveedores });
    expect(ok.body.finVida).toBe('2027-04');
    expect((await b.generar('2026-11')).total).toBe('100.00');
  });

  it('eliminar: solo la última y sin amortizaciones desde su mes', async () => {
    const { b, bien, mejora } = await escenario();
    await b.generar('2026-09');
    const m1 = (await mejora()).body.mejoras[0];
    await b.generar('2026-10');
    const m2 = (await mejora({ fecha: '2026-11-03', descripcion: 'Caja', mesesAdicionales: 0, importe: 1000 })).body.mejoras.find((x: { descripcion: string }) => x.descripcion === 'Caja');
    expect((await b.http.delete(`/api/bienes-uso/${bien.id}/mejoras/${m1.id}`)).body.message).toBe('Solo se puede eliminar la última mejora');
    expect((await b.http.delete(`/api/bienes-uso/${bien.id}/mejoras/${m2.id}`)).status).toBe(200);
    expect((await b.http.delete(`/api/bienes-uso/${bien.id}/mejoras/${m1.id}`)).body.message).toBe('El bien tiene amortizaciones desde 10/2026: anúlelas primero');
    expect(await b.saldo('1.2.01.002')).toBe('1500000.00');
  });

  it('planilla anexa: la mejora va en altas y controla con el Mayor', async () => {
    const { b, mejora } = await escenario();
    await b.generar('2026-09');
    await mejora();
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: b.empresaId, desde: { lte: new Date('2026-10-20') }, hasta: { gte: new Date('2026-10-20') } } });
    const p = (await b.http.get(`/api/bienes-uso/planilla?ejercicioId=${ej.id}&fecha=2026-10-31`)).body;
    expect(p.totales.altas).toBe('1500000.00');
    expect(p.control).toEqual({ origen: '0.00', amortizacion: '0.00' });
  });
});
