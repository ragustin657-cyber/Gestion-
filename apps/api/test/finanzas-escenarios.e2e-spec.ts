import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

const f = (s: string) => new Date(`${s}T00:00:00Z`);
type Fila = { etiqueta: string; saldo: string; ingresos: Record<string, string>; egresos: Record<string, string> };

describe('finanzas: escenarios del flujo de fondos (E82)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Hoy es 06/11/2026: un cliente que paga 20 días tarde, una cobranza, un vencido y una factura de proveedor. */
  const base = async () => {
    const t = await prepararTesoreria(app, prisma);
    const cc = (terceroId: string, origenTipo: string, importe: number, vence: string, saldo = importe) => prisma.movimientoCuentaCorriente.create({
      data: { empresaId: t.empresaId, terceroId, origenTipo, origenId: randomUUID(), fecha: f('2026-08-01'), fechaVencimiento: f(vence), monedaCodigo: 'ARS', importe, importePesos: importe, saldo, saldoPesos: saldo },
    });
    // Historia: factura vencida el 01/09 cobrada el 21/09 (20 días); otra de 3000 cobrada el 06/09 (5 días) → (1000×20 + 3000×5)/4000 = 8,75 → 9
    const cobro = async (vence: string, el: string, importe: number, credito: 'RECIBO' | 'VENTA' = 'RECIBO') => {
      const m = await cc(t.clienteId, 'VENTA', importe, vence, 0);
      const c = await cc(t.clienteId, credito, -importe, el, 0);
      await prisma.aplicacionCobro.create({ data: { empresaId: t.empresaId, numero: 1, terceroId: t.clienteId, fecha: f(el), origenTipo: credito === 'RECIBO' ? 'RECIBO' : 'VENTA', origenId: randomUUID(), creditoMovId: c.id, debitoMovId: m.id, importe, importePesosCredito: importe, importePesosDebito: importe, diferenciaCambio: 0 } });
    };
    await cobro('2026-09-01', '2026-09-21', 1000);
    await cobro('2026-09-01', '2026-09-06', 3000);
    // Un cobro de hace más de un año no cuenta
    await cobro('2025-01-01', '2025-06-01', 9000);
    // Una nota de crédito aplicada 60 días después del vencimiento no es un cobro
    await cobro('2026-08-01', '2026-09-30', 5000, 'VENTA');
    await cc(t.clienteId, 'VENTA', 60500, '2026-11-20');
    await cc(t.clienteId, 'VENTA', 12100, '2026-10-15');
    await cc(t.proveedorId, 'COMPRA', 24200, '2026-11-25');
    return t;
  };

  const sueldosEImpuestos = async (empresaId: string) => {
    const l = await prisma.liquidacion.create({ data: { empresaId, numero: 1, tipo: 'MENSUAL', anio: 2026, mes: 10, fechaPago: f('2026-11-04'), estado: 'CERRADA', creadoPor: 'test' } });
    const r = await prisma.reciboSueldo.create({
      data: { empresaId, liquidacionId: l.id, empleadoId: randomUUID(), apellido: 'Pérez', nombre: 'Ana', cuil: '27111111112', legajo: 1, categoria: 'A', basico: 1170, fechaIngreso: f('2020-01-01'), antiguedadAnios: 6, diasTrabajados: 30, totalRemunerativo: 1170, totalNoRemunerativo: 0, totalDescuentos: 170, neto: 1000 },
    });
    await prisma.reciboSueldoContribucion.create({ data: { empresaId, reciboId: r.id, codigo: 'JUB', nombre: 'Jubilación', destino: 'SEGURIDAD_SOCIAL', base: 1170, alicuota: 0.2, importe: 230, cuentaContableId: randomUUID() } });
    // Una liquidación en borrador posterior no cuenta
    await prisma.liquidacion.create({ data: { empresaId, numero: 2, tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: f('2026-12-04'), estado: 'BORRADOR', creadoPor: 'test' } });
    const iva = (mes: number, aPagar: number) => prisma.posicionIva.create({
      data: { empresaId, anio: 2026, mes, estado: 'CERRADA', debito: [], credito: [], totalDebito: 0, totalCredito: 0, saldoTecnicoAnterior: 0, libreAnterior: 0, retenciones: 0, percepciones: 0, saldoTecnicoAFavor: 0, impuestoDeterminado: aPagar, impuestoAPagar: aPagar, libreDisponibilidad: 0 },
    });
    await iva(9, 300);
    await iva(10, 500);
    await prisma.posicionIibb.create({ data: { empresaId, anio: 2026, mes: 10, ingresos: 0, detalle: [{ aPagar: '50.00' }, { aPagar: '25.00' }] } });
  };

  const crear = async (http: any, body: object) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const r = await http.post('/api/tesoreria/escenarios', body);
    if (r.status !== 201) throw new Error(JSON.stringify(r.body));
    return r.body as { id: string };
  };

  it('sin escenario: conceptos nuevos en cero y escenario null', async () => {
    const t = await base();
    const r = (await t.http.get('/api/tesoreria/flujo?hasta=2026-11-29')).body;
    expect(r.escenario).toBeNull();
    expect(r.filas[0].egresos).toMatchObject({ sueldos: '0.00', cargasSociales: '0.00', impuestos: '0.00', otrosEgresos: '0.00' });
    expect(r.filas[0].ingresos.otrosIngresos).toBe('0.00');
  });

  it('demora habitual del cliente y ajustes porcentuales', async () => {
    const t = await base();
    const e = await crear(t.http, { nombre: 'Pesimista', demoraClientes: true, ajusteCobranzas: -10, ajustePagos: 10 });
    const r = (await t.http.get(`/api/tesoreria/flujo?hasta=2026-12-31&agrupar=mes&escenarioId=${e.id}`)).body;
    expect(r.escenario).toEqual({ id: e.id, nombre: 'Pesimista' });
    // 60.500 vence el 20/11 + 9 días = 29/11, −10 %; el vencido (15/10 + 9 = 24/10) queda hoy, −10 %
    const d = (await t.http.get(`/api/tesoreria/flujo/detalle?desde=2026-11-06&hasta=2026-12-31&escenarioId=${e.id}`)).body;
    expect(d.map((x: { concepto: string; fecha: string; importe: string }) => [x.concepto, x.fecha, x.importe])).toEqual([
      ['cobranzas', '2026-11-29', '54450.00'], ['vencidoACobrar', '2026-11-06', '10890.00'], ['proveedores', '2026-11-25', '26620.00'],
    ]);
    expect(r.filas[0]).toMatchObject({ ingresos: { cobranzas: '54450.00', vencidoACobrar: '10890.00' }, egresos: { proveedores: '26620.00' } });
  });

  it('sueldos, cargas sociales, impuestos y partidas recurrentes', async () => {
    const t = await base();
    await sueldosEImpuestos(t.empresaId);
    const e = await crear(t.http, { nombre: 'Base', sueldos: true, impuestos: true, partidas: [{ descripcion: 'Alquiler', tipo: 'EGRESO', importe: 500, dia: 5 }, { descripcion: 'Préstamo', tipo: 'INGRESO', importe: 2000, dia: 15, desde: '2026-12', hasta: '2026-12' }] });
    const sin = (await t.http.get('/api/tesoreria/flujo?hasta=2027-01-31&agrupar=mes')).body;
    const con = (await t.http.get(`/api/tesoreria/flujo?hasta=2027-01-31&agrupar=mes&escenarioId=${e.id}`)).body;
    const egr = (x: Fila) => [x.egresos.sueldos, x.egresos.cargasSociales, x.egresos.impuestos, x.egresos.otrosEgresos, x.ingresos.otrosIngresos];
    expect(con.filas.map(egr)).toEqual([
      // Octubre: el neto sin pagar (04/11) va a hoy; IVA (500, 20/11) e IIBB (75, 15/11) de octubre con su importe real
      ['1000.00', '400.00', '575.00', '0.00', '0.00'],
      ['1000.00', '400.00', '475.00', '500.00', '2000.00'],
      ['1000.00', '400.00', '475.00', '500.00', '0.00'],
    ]);
    expect(Number(sin.filas[2].saldo) - Number(con.filas[2].saldo)).toBe(1000 + 400 + 575 + 2375 - 2000 + 2375);
    const d = (await t.http.get(`/api/tesoreria/flujo/detalle?desde=2026-12-01&hasta=2026-12-31&escenarioId=${e.id}`)).body;
    expect(d.map((x: { concepto: string; descripcion: string }) => [x.concepto, x.descripcion])).toEqual([
      ['otrosIngresos', 'Préstamo'], ['sueldos', 'Sueldos 11/2026 (proyectado)'], ['cargasSociales', 'Cargas sociales 11/2026 (proyectado)'],
      ['impuestos', 'Ingresos Brutos 11/2026 (proyectado)'], ['impuestos', 'IVA 11/2026 (proyectado)'], ['otrosEgresos', 'Alquiler'],
    ]);
  });

  it('exporta con el escenario', async () => {
    const t = await base();
    const e = await crear(t.http, { nombre: 'X', partidas: [{ descripcion: 'Alquiler', tipo: 'EGRESO', importe: 500, dia: 5 }] });
    const r = await t.http.get(`/api/tesoreria/flujo?hasta=2026-12-31&escenarioId=${e.id}&formato=xlsx`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('spreadsheetml');
  });

  it('validaciones, auditoría y permisos', async () => {
    const t = await base();
    const mal = await t.http.post('/api/tesoreria/escenarios', { nombre: 'Malo', ajusteCobranzas: 150 });
    expect([mal.status, JSON.stringify(mal.body.message)]).toEqual([400, expect.stringContaining('entre −100 % y +100 %')]);
    const dia = await t.http.post('/api/tesoreria/escenarios', { nombre: 'Malo', partidas: [{ descripcion: 'A', tipo: 'EGRESO', importe: 1, dia: 31 }] });
    expect(JSON.stringify(dia.body.message)).toContain('Día entre 1 y 28');
    const e = await crear(t.http, { nombre: 'Uno' });
    expect((await t.http.post('/api/tesoreria/escenarios', { nombre: 'uno' })).body.message).toBe('Ya existe un escenario con ese nombre');
    expect((await t.http.put(`/api/tesoreria/escenarios/${e.id}`, { nombre: 'Uno bis', sueldos: true })).status).toBe(200);
    expect(await prisma.auditoria.count({ where: { entidad: 'EscenarioFlujo', entidadId: e.id } })).toBe(2);
    expect((await t.http.get(`/api/tesoreria/flujo?escenarioId=${randomUUID()}`)).status).toBe(404);
    expect((await t.http.get('/api/tesoreria/flujo?escenarioId=no-uuid')).status).toBe(404);
    const largo = await t.http.get(`/api/tesoreria/flujo/detalle?desde=2026-11-06&hasta=9999-12-31&escenarioId=${e.id}`);
    expect([largo.status, largo.body.message]).toEqual([400, 'El detalle admite hasta 24 meses']);

    const lector = await otroUsuario(app, prisma, t.empresaId, ['tesoreria.ver']);
    expect((await lector.http.get('/api/tesoreria/escenarios')).body.map((x: { nombre: string }) => x.nombre)).toEqual(['Uno bis']);
    expect((await lector.http.get(`/api/tesoreria/flujo?escenarioId=${e.id}`)).status).toBe(200);
    expect((await lector.http.post('/api/tesoreria/escenarios', { nombre: 'Otro' })).status).toBe(403);
    expect((await lector.http.delete(`/api/tesoreria/escenarios/${e.id}`)).status).toBe(403);
    expect((await t.http.delete(`/api/tesoreria/escenarios/${e.id}`)).status).toBe(200);
    expect(await prisma.escenarioFlujo.count()).toBe(0);
  });

  it('usuario de sucursal: el escenario no se aplica', async () => {
    const t = await base();
    const e = await crear(t.http, { nombre: 'X', partidas: [{ descripcion: 'Alquiler', tipo: 'EGRESO', importe: 500, dia: 5 }] });
    const r = (await t.rosario.get(`/api/tesoreria/flujo?hasta=2026-12-31&agrupar=mes&escenarioId=${e.id}`)).body;
    expect(r.escenario).toBeNull();
    expect(r.filas[1].egresos.otrosEgresos).toBe('0.00');
  });
});
