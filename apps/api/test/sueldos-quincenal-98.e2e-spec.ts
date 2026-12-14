import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { datosCertificadoTrabajo } from '../src/sueldos/certificado-trabajo';
import { acumuladoEmpleado } from '../src/sueldos/ganancias/acumulado';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Recibo = { empleadoId: string; diasTrabajados: number; neto: string; totalDescuentos: string; renglones: { codigo: string; nombre: string; importe: string; clase: string }[] };
type Liq = { id: string; tipo: string; aviso?: string; asiento: { id: string } | null; recibos: Recibo[] };

describe('sueldos: primera quincena como anticipo (E98)', () => {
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
    const liq = async (id: string) => (await s.http.get(`/api/sueldos/liquidaciones/${id}`)).body as Liq;
    const crear = (tipo: string, mes = 11) => s.http.post('/api/sueldos/liquidaciones', { tipo, anio: 2026, mes, fechaPago: `2026-${String(mes).padStart(2, '0')}-${tipo === 'QUINCENA' ? 16 : 30}` });
    const err = async (p: Promise<{ status: number; body: { message: unknown } }>) => { const r = await p; return [r.status, r.body.message]; };
    const imp = (r: Recibo | undefined, codigo: string) => r?.renglones.find((x) => x.codigo === codigo)?.importe;
    return { ...s, liq, crear, err, imp };
  };

  it('quincena de mensualizados, anticipo en la mensual, cierres y reapertura', async () => {
    const x = await escenario();
    const cbu = '0110599520000001234567';
    const q = await x.empleado({ pagoQuincenal: true, cbu });
    const otro = await x.empleado({ cbu });
    expect((await prisma.empleado.findUniqueOrThrow({ where: { id: q.id } })).pagoQuincenal).toBe(true);
    const cq = await x.crear('QUINCENA');
    expect(cq.status).toBe(201);
    expect(await x.err(x.crear('QUINCENA'))).toEqual([400, 'Ya existe la liquidación de la primera quincena de 11/2026']);
    let quin = await x.liq(cq.body.id);
    expect(quin.recibos.map((r) => r.empleadoId)).toEqual([q.id]);
    const rq = quin.recibos[0];
    expect([x.imp(rq, '100'), x.imp(rq, '110'), x.imp(rq, '120'), rq.diasTrabajados, rq.neto]).toEqual(['500000.00', '25000.00', undefined, 15, '422625.00']);
    // Solo días u horas en la quincena
    expect(await x.err(x.http.put(`/api/sueldos/liquidaciones/${cq.body.id}/novedades`, { empleadoId: q.id, novedades: [{ tipo: 'HORAS_EXTRA_50', cantidad: 2 }] }))).toEqual([400, 'En la primera quincena solo se cargan días u horas trabajados']);
    // Mensual con la quincena en borrador: aviso, sin anticipo, no se cierra
    const cm = await x.crear('MENSUAL');
    let men = await x.liq(cm.body.id);
    expect(men.aviso).toContain('La primera quincena de 11/2026 no está cerrada: no se descuenta el anticipo');
    expect(x.imp(men.recibos.find((r) => r.empleadoId === q.id), '690')).toBeUndefined();
    expect(await x.err(x.http.post(`/api/sueldos/liquidaciones/${cm.body.id}/cerrar`))).toEqual([400, 'Cierre primero la primera quincena de 11/2026']);
    // Cierre de la quincena: sin asiento
    expect((await x.http.post(`/api/sueldos/liquidaciones/${cq.body.id}/cerrar`)).status).toBe(201);
    quin = await x.liq(cq.body.id);
    expect(quin.asiento).toBeNull();
    expect(await x.err(x.http.get(`/api/sueldos/liquidaciones/${cq.body.id}/lsd`))).toEqual([400, 'La primera quincena se declara en la liquidación mensual']);
    // La mensual descuenta el anticipo
    men = await x.liq(cm.body.id);
    const rm = men.recibos.find((r) => r.empleadoId === q.id)!, ro = men.recibos.find((r) => r.empleadoId === otro.id)!;
    expect(x.imp(rm, '690')).toBe('422625.00');
    expect(rm.renglones.find((y) => y.codigo === '690')).toMatchObject({ nombre: 'Anticipo primera quincena', clase: 'DESCUENTO' });
    expect(x.imp(ro, '690')).toBeUndefined();
    expect((Number(ro.neto) - Number(rm.neto)).toFixed(2)).toBe('422625.00');
    expect(men.aviso ?? '').not.toContain('primera quincena');
    // El asiento de la mensual balancea: Sueldos a pagar recibe el neto más el anticipo
    expect((await x.http.post(`/api/sueldos/liquidaciones/${cm.body.id}/cerrar`)).status).toBe(201);
    men = await x.liq(cm.body.id);
    expect(men.asiento).not.toBeNull();
    const cfg = await prisma.configuracionSueldos.findFirstOrThrow({ where: { empresaId: x.empresaId } });
    const sap = await prisma.asientoRenglon.findMany({ where: { asientoId: men.asiento!.id, cuentaContableId: cfg.cuentaSueldosAPagarId! } });
    expect(sap.reduce((t, y) => t + Number(y.haber ?? 0) - Number(y.debe ?? 0), 0).toFixed(2)).toBe((Number(rm.neto) + Number(ro.neto) + 422625).toFixed(2));
    // El LSD de la mensual se genera (el 690 no va al registro 03)
    const lsd = await x.http.get(`/api/sueldos/liquidaciones/${cm.body.id}/lsd`);
    expect([lsd.status, lsd.body.message]).toEqual([200, undefined]);
    // Reapertura de la quincena bloqueada por la mensual cerrada; no se crea quincena con la mensual cerrada
    expect(await x.err(x.http.post(`/api/sueldos/liquidaciones/${cq.body.id}/reabrir`))).toEqual([400, 'La primera quincena se descontó en la liquidación mensual de 11/2026: reábrala primero']);
    await prisma.liquidacion.deleteMany({ where: { id: cq.body.id } });
    expect(await x.err(x.crear('QUINCENA'))).toEqual([400, 'La liquidación mensual de 11/2026 ya está cerrada']);
  });

  it('jornalizado quincenal: días de la quincena y de la mensual se suman', async () => {
    const x = await escenario();
    expect((await x.http.post('/api/sueldos/categorias', { convenioId: x.convenio.id, nombre: 'Ayudante jornal', orden: 50, remuneracion: 'DIARIA' })).status).toBe(201);
    await x.escala('Ayudante jornal', '2026-01', 40000);
    const j = await x.empleado({ categoria: 'Ayudante jornal', pagoQuincenal: true });
    const cq = await x.crear('QUINCENA');
    const nov = (id: string, novedades: unknown[]) => x.http.put(`/api/sueldos/liquidaciones/${id}/novedades`, { empleadoId: j.id, novedades });
    expect(await x.err(nov(cq.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 16 }]))).toEqual([400, 'Los días trabajados (16) superan los días de la quincena (15)']);
    expect((await nov(cq.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 10 }])).status).toBe(200);
    expect(x.imp((await x.liq(cq.body.id)).recibos[0], '100')).toBe('400000.00');
    const cm = await x.crear('MENSUAL');
    expect(await x.err(nov(cm.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 21 }]))).toEqual([400, 'Los días trabajados (31) superan los días del mes (30)']);
    expect((await nov(cm.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 12 }])).status).toBe(200);
    const men = await x.liq(cm.body.id);
    expect(x.imp(men.recibos[0], '100')).toBe('880000.00');
    expect(men.aviso ?? '').not.toContain('Sin días u horas');
    // El tope del mes también se controla al cargar la quincena (días de la mensual + de la quincena)
    expect((await nov(cm.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 18 }])).status).toBe(200);
    expect(await x.err(nov(cq.body.id, [{ tipo: 'DIAS_TRABAJADOS', cantidad: 13 }]))).toEqual([400, 'Los días trabajados del mes (31) superan los días del mes (30)']);
  });

  it('la quincena se paga; no duplica Ganancias; licencias, certificado, PDF y cierres tardíos', async () => {
    const x = await escenario();
    const cbu = '0110599520000001234567';
    const q = await x.empleado({ pagoQuincenal: true, cbu });
    const otro = await x.empleado({ cbu });
    const banco = (await x.http.post('/api/tesoreria/bancos', { nombre: 'Banco Nación' })).body;
    const ars = (await x.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: banco.id, numero: '1', monedaCodigo: 'ARS', cuentaContableId: await x.cuenta('1.1.01.002') })).body as { id: string };
    const cq = await x.crear('QUINCENA');
    expect((await x.http.post(`/api/sueldos/liquidaciones/${cq.body.id}/cerrar`)).status).toBe(201);
    // Se paga sin asiento propio: debita Sueldos a pagar
    const pago = await x.http.post(`/api/sueldos/liquidaciones/${cq.body.id}/pagos`, { fecha: '2026-11-16', cuentaBancariaId: ars.id });
    expect([pago.status, pago.body.message]).toEqual([201, undefined]);
    // El acumulado de Ganancias no toma la quincena (la mensual liquida el mes completo)
    const acum = await acumuladoEmpleado(prisma as never, q.id, 2026, { fechaPago: new Date('2026-11-30T00:00:00Z'), mes: 11 });
    expect(acum.brutaSinSac.toFixed(2)).toBe('0.00');
    // PDF de recibos con su nombre propio
    const pdf = await x.http.get(`/api/sueldos/liquidaciones/${cq.body.id}/recibos.pdf`);
    expect(pdf.headers['content-disposition']).toContain('recibos-2026-11-quincena');
    // Licencias sin goce: la quincena cerrada solo bloquea días 1 a 15 de quien está en ella
    const lic = (empleadoId: string, desde: string) => x.http.post('/api/sueldos/licencias', { empleadoId, tipo: 'SIN_GOCE', desde, hasta: desde });
    expect((await lic(otro.id, '2026-11-05')).status).toBe(201);
    expect((await lic(q.id, '2026-11-20')).status).toBe(201);
    expect(await x.err(lic(q.id, '2026-11-05'))).toEqual([400, 'La liquidación de la primera quincena de 11/2026 ya está cerrada: reábrala para cargar o cambiar la licencia sin goce']);
    // Final del quincenal (egreso 25/11): descuenta el anticipo; el certificado no lista la quincena
    const eg = await x.http.post('/api/sueldos/egresos', { empleadoId: q.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-25', preavisoOtorgado: false, fechaPago: '2026-11-30' });
    expect(eg.status).toBe(201);
    const fid = eg.body.liquidacionId ?? eg.body.id;
    expect(x.imp((await x.liq(fid)).recibos[0], '690')).toBeDefined();
    expect((await x.http.post(`/api/sueldos/liquidaciones/${fid}/cerrar`)).status).toBe(201);
    const cert = await datosCertificadoTrabajo(prisma as never, x.empresaId, fid);
    expect(cert.periodos.map((p) => p.periodo)).toEqual(['Final 11/2026']);
  });

  it('no se cierra una quincena con la mensual del mes cerrada; excluye a quien tiene la final cerrada', async () => {
    const x = await escenario();
    const cbu = '0110599520000001234567';
    const a = await x.empleado({ cbu });
    const b = await x.empleado({ pagoQuincenal: true, cbu });
    // b se va el 20/11 con la final cerrada antes de existir la quincena
    const eg = await x.http.post('/api/sueldos/egresos', { empleadoId: b.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-20', preavisoOtorgado: false, fechaPago: '2026-11-25' });
    expect((await x.http.post(`/api/sueldos/liquidaciones/${eg.body.liquidacionId ?? eg.body.id}/cerrar`)).status).toBe(201);
    const cq = await x.crear('QUINCENA');
    expect((await x.liq(cq.body.id)).recibos).toEqual([]);
    // La mensual cierra con la quincena vacía; después a pasa a cobrar quincena
    const cm = await x.crear('MENSUAL');
    expect((await x.http.post(`/api/sueldos/liquidaciones/${cm.body.id}/cerrar`)).status).toBe(201);
    await prisma.empleado.update({ where: { id: a.id }, data: { pagoQuincenal: true } });
    expect(await x.err(x.http.post(`/api/sueldos/liquidaciones/${cq.body.id}/cerrar`))).toEqual([400, 'La liquidación mensual de 11/2026 ya está cerrada']);
  });
});
