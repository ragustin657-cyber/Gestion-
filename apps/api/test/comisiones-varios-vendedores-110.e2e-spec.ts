import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

interface Fila { nombre: string; ventas: string; comision: string; liquidable: boolean; detalle: { tipo: string; comision: string; neto: string }[] }

/** Entrega 110: varios vendedores por factura. */
describe('comisiones: varios vendedores por factura (110)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async (momentoComision: 'COBRADO' | 'FACTURADO' = 'COBRADO') => {
    const v = await prepararVentas(app, prisma);
    const vendedor = async (nombre: string, cuit: string) => {
      const prov = await v.http.post('/api/terceros', { esProveedor: true, razonSocial: `${nombre} SA`, cuit, condicionIva: 'RESPONSABLE_INSCRIPTO' });
      const r = await v.http.post('/api/ventas/vendedores', { nombre, tipo: 'EXTERNO', porcentaje: 3, proveedorId: prov.body.id, momentoComision });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const perez = await vendedor('Pérez', '30-71234567-1');
    const gomez = await vendedor('Gómez', '30-71999888-3');
    const compartida = (o: Record<string, unknown> = {}) => v.factura({ vendedorId: perez.id, vendedoresAdicionales: [{ vendedorId: gomez.id, participacion: 30 }], ...o });
    const recibo = async (fc: { id: string }, fecha: string) => {
      const r = await v.http.post('/api/ventas/recibos', { terceroId: v.clienteRI.id, fecha, puntoVentaId: v.puntoVenta.id, cajaId: v.caja.id, efectivo: { importe: 1210 }, cheques: [], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string };
    };
    const mes = async (anio = 2026, m = 11) => (await v.http.get(`/api/ventas/comisiones?anio=${anio}&mes=${m}`)).body.vendedores as Fila[];
    const liquidar = async (anio = 2026, m = 11) => v.http.post('/api/ventas/comisiones', { anio, mes: m });
    const porVendedor = (fs: Fila[]) => fs.map((f) => [f.nombre, f.detalle.map((d) => [d.tipo, d.comision])]);
    return { ...v, perez, gomez, compartida, recibo, mes, liquidar, porVendedor };
  };

  it('reparte el cobro; la anulación descuenta a cada uno lo suyo', async () => {
    const x = await escenario();
    const fc = await x.compartida();
    const leida = await x.http.get(`/api/ventas/comprobantes/${fc.id}`);
    expect(leida.body.vendedoresAdicionales).toEqual([{ vendedorId: x.gomez.id, participacion: '30.00' }]);
    const rec = await x.recibo(fc, '2026-11-05');
    const nov = await x.mes();
    expect(x.porVendedor(nov)).toEqual([['Gómez', [['COBRO', '9.00']]], ['Pérez', [['COBRO', '21.00']]]]);
    expect(nov.map((f) => f.ventas)).toEqual(['300.00', '700.00']);
    expect((await x.liquidar()).status).toBe(201);
    const an = await x.http.post(`/api/ventas/recibos/${rec.id}/anular`, { motivo: 'Error' });
    expect(an.status).toBe(200);
    expect(x.porVendedor(await x.mes(2026, 12))).toEqual([['Gómez', [['ANULACION', '-9.00']]], ['Pérez', [['ANULACION', '-21.00']]]]);
  });

  it('un vendedor diferido no bloquea al otro ni se duplica', async () => {
    const x = await escenario();
    // Octubre: Gómez cobra 30 propios y se liquida; en noviembre se anula ese cobro (−30)
    const oct = await x.factura({ vendedorId: x.gomez.id, fecha: '2026-10-02', fechaVencimiento: '2026-11-02' });
    const recOct = await x.recibo(oct, '2026-10-05');
    expect((await x.liquidar(2026, 10)).status).toBe(201);
    expect((await x.http.post(`/api/ventas/recibos/${recOct.id}/anular`, { motivo: 'Error' })).status).toBe(200);
    const fc = await x.compartida();
    await x.recibo(fc, '2026-11-05');
    const l = await x.liquidar();
    expect([l.status, l.body.vendedores?.map((v: { nombre: string; comision: string }) => [v.nombre, v.comision])]).toEqual([201, [['Pérez', '21.00']]]);
    expect(x.porVendedor(await x.mes(2026, 12))).toEqual([['Gómez', [['COBRO', '9.00'], ['ANULACION', '-30.00']]]]);
  });

  it('sobre lo facturado: factura y NC repartidas', async () => {
    const x = await escenario('FACTURADO');
    const fc = await x.compartida();
    const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 500, alicuota: 21 }], emitir: true }));
    expect(nc.status).toBe(201);
    expect(x.porVendedor(await x.mes())).toEqual([['Gómez', [['FACTURA', '9.00'], ['NOTA_CREDITO', '-4.50']]], ['Pérez', [['FACTURA', '21.00'], ['NOTA_CREDITO', '-10.50']]]]);
    expect((await x.liquidar()).status).toBe(201);
    expect(await x.mes()).toEqual([]);
  });

  it('revisión: rechazo de cheque repartido; anular después descuenta a cada uno su cobro menos su rechazo', async () => {
    const x = await escenario();
    const banco = (await x.http.post('/api/tesoreria/bancos', { nombre: 'Banco Nación' })).body;
    const cuenta = (await x.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: banco.id, numero: '1', monedaCodigo: 'ARS', cuentaContableId: await x.cuenta('1.1.01.002') })).body as { id: string };
    const fc = await x.compartida();
    const cheque = { tipo: 'FISICO', banco: 'Galicia', numero: '77001', libradorNombre: 'Librador SA', libradorCuit: '30500010912', fechaEmision: '2026-11-01', fechaPago: '2026-11-04', importe: 600 };
    const r = await x.http.post('/api/ventas/recibos', { terceroId: x.clienteRI.id, fecha: '2026-11-03', puntoVentaId: x.puntoVenta.id, cajaId: x.caja.id, efectivo: { importe: 610 }, cheques: [cheque], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe: 1210 }] });
    expect(r.status).toBe(201);
    const ch = await prisma.chequeTercero.findFirstOrThrow({ where: { empresaId: x.empresaId, numero: '77001' } });
    expect((await x.http.post('/api/tesoreria/depositos', { fecha: '2026-11-05', cajaId: x.caja.id, cuentaBancariaId: cuenta.id, cheques: [ch.id] })).status).toBe(201);
    expect((await x.http.post(`/api/tesoreria/cheques/${ch.id}/rechazar`, { fecha: '2026-11-05', motivo: 'Sin fondos' })).status).toBe(200);
    // Rechazo total −14,88 (30 × 600 / 1210): 30 % para Gómez, el resto para Pérez
    expect(x.porVendedor(await x.mes())).toEqual([['Gómez', [['COBRO', '9.00'], ['RECHAZO', '-4.46']]], ['Pérez', [['COBRO', '21.00'], ['RECHAZO', '-10.42']]]]);
    expect((await x.liquidar()).status).toBe(201);
    await prisma.aplicacionCobro.updateMany({ where: { empresaId: x.empresaId }, data: { anulada: true } });
    expect(x.porVendedor(await x.mes(2026, 12))).toEqual([['Gómez', [['ANULACION', '-4.54']]], ['Pérez', [['ANULACION', '-10.58']]]]);
  });

  it('revisión E130: con el vendedor habitual inactivo y adicionales, el error lo nombra; un adicional inactivo pide quitar la fila', async () => {
    const x = await escenario();
    await prisma.tercero.update({ where: { id: x.clienteRI.id }, data: { vendedorId: x.gomez.id } });
    await prisma.vendedor.update({ where: { id: x.gomez.id }, data: { activo: false } });
    const r = await x.http.post('/api/ventas/comprobantes', x.datos({ vendedoresAdicionales: [{ vendedorId: x.perez.id, participacion: 30 }] }));
    expect([r.status, r.body.message]).toEqual([400, 'El vendedor habitual Gómez está inactivo: elija otro vendedor principal o quite los vendedores adicionales']);
    // Sin adicionales se sigue facturando sin vendedor
    expect((await x.http.post('/api/ventas/comprobantes', x.datos())).status).toBe(201);
    const ad = await x.http.post('/api/ventas/comprobantes', x.datos({ vendedorId: x.perez.id, vendedoresAdicionales: [{ vendedorId: x.gomez.id, participacion: 30 }] }));
    expect([ad.status, ad.body.message]).toEqual([400, 'El vendedor Gómez está inactivo: elija otro o quite la fila']);
  });

  it('revisión: adicional inactivo; el borrador conserva el que ya tenía; la NC copia el reparto', async () => {
    const x = await escenario();
    const borrador = await x.http.post('/api/ventas/comprobantes', x.datos({ vendedorId: x.perez.id, vendedoresAdicionales: [{ vendedorId: x.gomez.id, participacion: 30 }] }));
    expect(borrador.status).toBe(201);
    await prisma.vendedor.update({ where: { id: x.gomez.id }, data: { activo: false } });
    const nuevo = await x.http.post('/api/ventas/comprobantes', x.datos({ vendedorId: x.perez.id, vendedoresAdicionales: [{ vendedorId: x.gomez.id, participacion: 30 }] }));
    expect([nuevo.status, nuevo.body.message]).toEqual([400, 'El vendedor Gómez está inactivo: elija otro o quite la fila']);
    const mod = await x.http.put(`/api/ventas/comprobantes/${borrador.body.id}`, { ...x.datos({ vendedorId: x.perez.id, vendedoresAdicionales: [{ vendedorId: x.gomez.id, participacion: 40 }] }), version: borrador.body.version });
    expect([mod.status, mod.body.message]).toEqual([200, undefined]);
    expect((await x.http.get(`/api/ventas/comprobantes/${borrador.body.id}`)).body.vendedoresAdicionales).toEqual([{ vendedorId: x.gomez.id, participacion: '40.00' }]);
    await prisma.vendedor.update({ where: { id: x.gomez.id }, data: { activo: true } });
    const fc = await x.compartida();
    const nc = await x.http.post('/api/ventas/comprobantes', x.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 100, alicuota: 21 }] }));
    expect([nc.status, nc.body.vendedoresAdicionales]).toEqual([201, [{ vendedorId: x.gomez.id, participacion: '30.00' }]]);
  });

  it('validaciones', async () => {
    const x = await escenario();
    const intento = async (o: Record<string, unknown>) => {
      const r = await x.http.post('/api/ventas/comprobantes', x.datos(o));
      return [r.status, r.body.message];
    };
    const g = (participacion: number) => ({ vendedorId: x.gomez.id, participacion });
    expect(await intento({ vendedorId: x.perez.id, vendedoresAdicionales: [g(100)] })).toEqual([400, 'La participación de los vendedores adicionales debe sumar menos de 100']);
    expect(await intento({ vendedorId: x.perez.id, vendedoresAdicionales: [g(10), g(10)] })).toEqual([400, 'Vendedor adicional repetido']);
    expect(await intento({ vendedorId: x.perez.id, vendedoresAdicionales: [{ vendedorId: x.perez.id, participacion: 10 }] })).toEqual([400, 'El vendedor principal no puede ser también adicional']);
    expect(await intento({ vendedorId: null, vendedoresAdicionales: [g(10)] })).toEqual([400, 'Indique el vendedor principal para repartir la comisión']);
    expect((await intento({ vendedorId: x.perez.id, vendedoresAdicionales: [g(0)] }))[0]).toBe(400);
  });
});
