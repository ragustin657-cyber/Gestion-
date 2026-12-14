import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararBienes } from './helpers-bienes';
import { prepararVentas } from './helpers-ventas';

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
    expect((await b.http.delete(`/api/bienes-uso/${bien.id}/mejoras/${m1.id}`)).body.message).toBe('Solo se puede eliminar la última mejora o revalúo');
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
    // Reexpresada: la parte de la mejora (en altas y en la amortización) desde su mes
    await b.generar('2026-10');
    for (const [mes, valor] of [[3, 100], [10, 200]]) await prisma.indiceInflacion.create({ data: { anio: 2026, mes, valor, actualizadoPor: 't' } });
    const r = (await b.http.get(`/api/bienes-uso/planilla?ejercicioId=${ej.id}&fecha=2026-10-31&reexpresar=true`)).body;
    // 1.200.000 × 2 + 300.000; (140.000 + 16.307,69) × 2 + 4.615,39 (reparto por lo que falta amortizar)
    expect(r.totales).toMatchObject({ altas: '2700000.00', amortEjercicio: '317230.77' });
  });

  it('revisión: asientos por componente (ajuste por inflación), fechas y venta en curso', async () => {
    const v = await prepararVentas(app, prisma);
    const b = await prepararBienes(app, prisma, v);
    const { bien } = await b.facturaBien({ neto: 1200000 });
    const mejora = (o: object = {}) => b.http.post(`/api/bienes-uso/${bien.id}/mejoras`, { fecha: '2026-10-20', descripcion: 'Motor nuevo', importe: 300000, mesesAdicionales: 12, cuentaContrapartidaId: b.cuentaCapital, ...o });
    const fo = (r: { fechaOrigen: Date | null }) => r.fechaOrigen?.toISOString().slice(0, 10);
    const lineas = async (id: string) => (await prisma.asiento.findUniqueOrThrow({ where: { id }, include: { renglones: true } })).renglones;
    expect((await mejora({ fecha: '2026-12-01' })).body.message).toBe('La mejora no puede ser de un mes futuro');
    await b.generar('2026-09');
    // Con la venta del bien en emisión no se agregan mejoras
    const venta = await v.http.post('/api/ventas/comprobantes', v.datos({ fecha: '2026-10-15', fechaVencimiento: '2026-11-15', renglones: [{ bienUsoId: bien.id, descripcion: 'Camioneta', cantidad: 1, precioUnitario: 1100000, alicuota: 21 }] }));
    expect(venta.status).toBe(201);
    await prisma.comprobanteVenta.update({ where: { id: venta.body.id }, data: { emisionEnCurso: new Date() } });
    expect((await mejora()).body.message).toBe(`El bien N° ${bien.numero} se está vendiendo: no se le agregan mejoras`);
    await prisma.comprobanteVenta.update({ where: { id: venta.body.id }, data: { emisionEnCurso: null } });
    await prisma.comprobanteVentaRenglon.updateMany({ where: { comprobanteId: venta.body.id }, data: { bienUsoId: null } });
    expect((await mejora()).status).toBe(201);
    // La baja no puede ser anterior a la última mejora
    expect((await b.http.post(`/api/bienes-uso/${bien.id}/baja`, { fecha: '2026-10-10', motivo: 'DESUSO' })).body.message).toBe('La fecha de baja no puede ser anterior a la última mejora');
    // Amortización: la parte de la mejora se reexpresa desde su mes
    const g = await b.generar('2026-10');
    const am = await lineas(g.asientoId);
    expect(am.filter((r) => Number(r.debe) > 0).map((r) => [Number(r.debe).toFixed(2), fo(r)]).sort()).toEqual([['16307.69', '2026-03-01'], ['4615.39', '2026-10-01']]);
    // Baja: cada componente con su fecha de origen
    const baja = await b.http.post(`/api/bienes-uso/${bien.id}/baja`, { fecha: '2026-11-25', motivo: 'DESUSO' });
    expect(baja.status).toBe(201);
    const origen = await b.cuenta('1.2.01.002');
    const bl = await lineas(baja.body.asientoBajaId);
    expect(bl.filter((r) => r.cuentaContableId === origen).map((r) => [Number(r.haber).toFixed(2), fo(r)]).sort()).toEqual([['1200000.00', '2026-03-01'], ['300000.00', '2026-10-01']]);
    const amort = await b.cuenta('1.2.02.002');
    expect(bl.filter((r) => r.cuentaContableId === amort).map((r) => [Number(r.debe).toFixed(2), fo(r)]).sort()).toEqual([['156307.69', '2026-03-01'], ['4615.39', '2026-10-01']]);
    expect([await b.saldo('1.2.01.002'), await b.saldo('1.2.02.002')]).toEqual(['0.00', '0.00']);
  });

  it('revisión: con mejoras no se modifica, no se elimina ni se anula la factura', async () => {
    const b = await prepararBienes(app, prisma);
    const { bien, comprobanteId } = await b.facturaBien({ neto: 1200000 });
    const r = await b.http.post(`/api/bienes-uso/${bien.id}/mejoras`, { fecha: '2026-03-20', descripcion: 'Accesorio', importe: 1000, mesesAdicionales: 0, cuentaContrapartidaId: b.cuentaCapital });
    expect(r.status).toBe(201);
    expect((await b.http.put(`/api/bienes-uso/${bien.id}`, { valorResidual: 10 })).body.message).toBe('El bien tiene mejoras: elimínelas para modificarlo');
    const rubro = await b.rubro('Rodados');
    const manual = (await b.http.post('/api/bienes-uso', { origen: 'MANUAL', descripcion: 'Manual', rubroId: rubro.id, fechaAlta: '2026-03-15', valorOrigen: 300000, vidaUtilMeses: 24, cuentaContrapartidaId: b.cuentaCapital })).body;
    expect((await b.http.post(`/api/bienes-uso/${manual.id}/mejoras`, { fecha: '2026-03-20', descripcion: 'Accesorio', importe: 1000, cuentaContrapartidaId: b.cuentaCapital })).status).toBe(201);
    expect((await b.http.delete(`/api/bienes-uso/${manual.id}`)).body.message).toBe('El bien tiene mejoras: elimínelas primero');
    expect((await b.http.post(`/api/compras/comprobantes/${comprobanteId}/anular`, { motivo: 'Error' })).body.message).toBe(`El bien N° ${bien.numero} tiene mejoras: elimínelas primero`);
  });
});
