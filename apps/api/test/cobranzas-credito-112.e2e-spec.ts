import { INestApplication } from '@nestjs/common';
import { ArcaSimulado } from '../src/arca/arca-simulado';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararVentas } from './helpers-ventas';

/** Entrega 112: cobradores por cliente y control de crédito al emitir. */
describe('cobranzas: cobradores y control de crédito (112)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  // Facturas vencidas hace mucho (el control de mora mira la fecha de hoy)
  const vieja = { fecha: '2026-09-01', fechaVencimiento: '2026-09-15' };

  it('cobradores: ABM, asignación al cliente y filtro de la agenda', async () => {
    const v = await prepararVentas(app, prisma);
    const c = await v.http.post('/api/ventas/cobradores', { nombre: 'Ruiz' });
    expect([c.status, c.body.nombre, c.body.activo]).toEqual([201, 'Ruiz', true]);
    const dup = await v.http.post('/api/ventas/cobradores', { nombre: 'Ruiz' });
    expect([dup.status, dup.body.message]).toEqual([400, 'Ya existe el cobrador Ruiz']);
    expect((await v.http.patch(`/api/ventas/cobradores/${c.body.id}`, { nombre: 'Ruiz Díaz', activo: true })).status).toBe(200);
    expect((await v.http.get('/api/ventas/cobradores')).body.map((x: { nombre: string }) => x.nombre)).toEqual(['Ruiz Díaz']);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { cobradorId: c.body.id })).status).toBe(200);
    await v.factura(vieja);
    const agenda = (q: string) => v.http.get(`/api/ventas/cobranzas?${q}`).then((r) => r.body.clientes as { terceroId: string; cobrador: string | null }[]);
    expect((await agenda(`cobradorId=${c.body.id}`)).map((f) => [f.terceroId, f.cobrador])).toEqual([[v.clienteRI.id, 'Ruiz Díaz']]);
    expect(await agenda('cobradorId=ninguno')).toEqual([]);
    expect((await agenda('')).length).toBe(1);
  });

  it('límite de crédito: deuda + comprobante; el saldo a favor resta; la NC no se bloquea', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 2000 })).status).toBe(200);
    const fc = await v.factura();
    const r = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: deuda $1.210,00 + este comprobante $1.210,00 = $2.420,00 (límite $2.000,00)`]);
    const nc = await v.http.post('/api/ventas/comprobantes', v.datos({ tipo: 'NOTA_CREDITO', comprobanteAsociadoId: fc.id, renglones: [{ descripcion: 'Bonificación', cantidad: 1, precioUnitario: 500, alicuota: 21 }], emitir: true }));
    expect(nc.status).toBe(201);
    // Deuda 1210 − 605 = 605: entra otra factura de 1210 (1815 ≤ 2000)
    const borrador = await prisma.comprobanteVenta.findFirstOrThrow({ where: { empresaId: v.empresaId, estado: { not: 'AUTORIZADO' } } });
    const e = await v.http.post(`/api/ventas/comprobantes/${borrador.id}/emitir`, {});
    expect([e.status, e.body.estado]).toEqual([201, 'AUTORIZADO']);
  });

  it('mora: deuda vencida hace más de los días permitidos', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    await v.factura(vieja);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { diasMoraBloqueo: 30 })).status).toBe(200);
    const r = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(new RegExp(`^${nombre} tiene deuda vencida hace \\d+ días \\(máximo 30\\)$`));
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { diasMoraBloqueo: 3650 })).status).toBe(200);
    const ok = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([ok.status, ok.body.message]).toEqual([201, undefined]);
  });

  it('exceder el crédito: con permiso emite y audita; sin permiso, 400', async () => {
    const v = await prepararVentas(app, prisma);
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 100 });
    const sinPermiso = (await otroUsuario(app, prisma, v.empresaId, ['venta.emitir', 'venta.ver'])).http;
    const r1 = await sinPermiso.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true, excederCredito: true });
    expect([r1.status, r1.body.message]).toEqual([400, 'No tiene permiso para exceder el crédito del cliente']);
    const conPermiso = (await otroUsuario(app, prisma, v.empresaId, ['venta.emitir', 'venta.ver', 'venta.excederCredito'])).http;
    const borrador = await prisma.comprobanteVenta.findFirstOrThrow({ where: { empresaId: v.empresaId } });
    const r2 = await conPermiso.post(`/api/ventas/comprobantes/${borrador.id}/emitir`, { excederCredito: true });
    expect([r2.status, r2.body.estado]).toEqual([201, 'AUTORIZADO']);
    const aud = await prisma.auditoria.findMany({ where: { empresaId: v.empresaId, entidadId: borrador.id } });
    expect(JSON.stringify(aud.map((a) => a.datos))).toContain('excedeCredito');
  });
  it('revisión: los comprobantes en emisión (número reservado) cuentan para el límite', async () => {
    const v = await prepararVentas(app, prisma);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 2000 })).status).toBe(200);
    const b = await v.http.post('/api/ventas/comprobantes', v.datos());
    expect(b.status).toBe(201);
    await prisma.comprobanteVenta.update({ where: { id: b.body.id }, data: { tipo: 'NOTA_DEBITO', numeroReservado: 77, emisionEnCurso: new Date(), estado: 'PENDIENTE_CAE' } });
    const r = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, expect.stringContaining('deuda $1.210,00 + este comprobante $1.210,00')]);
  });

  it('revisión: las notas de débito de intereses no se bloquean por la mora del cliente', async () => {
    const v = await prepararVentas(app, prisma);
    await v.http.put('/api/ventas/intereses/configuracion', { tasaMensual: 5 });
    await v.factura(vieja);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { diasMoraBloqueo: 30, limiteCredito: 1300 })).status).toBe(200);
    const l = await v.http.post('/api/ventas/intereses', { anio: 2026, mes: 10 });
    expect(l.status).toBe(201);
    expect(l.body.notas.map((n: { estado: string; mensaje?: string }) => [n.estado, n.mensaje])).toEqual([['AUTORIZADO', undefined]]);
  });

  it('E162: un anticipo suelto resta de la deuda y el mensaje lo muestra como saldo a favor', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    await v.cobro(300);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 500 })).status).toBe(200);
    const r = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: saldo a favor $300,00 − este comprobante $1.210,00 = deuda $910,00 (límite $500,00)`]);
    // Con límite 1.000 entra (−300 + 1.210 = 910); la siguiente ya no (910 + 1.210)
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 1000 })).status).toBe(200);
    const borrador = await prisma.comprobanteVenta.findFirstOrThrow({ where: { empresaId: v.empresaId } });
    expect((await v.http.post(`/api/ventas/comprobantes/${borrador.id}/emitir`, {})).body.estado).toBe('AUTORIZADO');
    const r2 = await v.http.post('/api/ventas/comprobantes', { ...v.datos(), emitir: true });
    expect([r2.status, r2.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: deuda $910,00 + este comprobante $1.210,00 = $2.120,00 (límite $1.000,00)`]);
  });

  it('E162: la deuda y el comprobante en dólares cuentan en pesos a su cotización', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 100500 })).status).toBe(200);
    const usd = (precio: number, cotizacion: number) => v.datos({ monedaCodigo: 'USD', cotizacion, renglones: [{ descripcion: 'Servicio', cantidad: 1, precioUnitario: precio, alicuota: 'EXENTO' }] });
    const fc = await v.http.post('/api/ventas/comprobantes', { ...usd(100, 1000), emitir: true });
    expect([fc.status, fc.body.estado]).toEqual([201, 'AUTORIZADO']);
    const r = await v.http.post('/api/ventas/comprobantes', { ...usd(1, 1100), emitir: true });
    expect([r.status, r.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: deuda $100.000,00 + este comprobante $1.100,00 = $101.100,00 (límite $100.500,00)`]);
  });

  it('E162: una nota de débito común sí se controla contra el límite', async () => {
    const v = await prepararVentas(app, prisma);
    const nombre = (await prisma.tercero.findUniqueOrThrow({ where: { id: v.clienteRI.id } })).razonSocial;
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 2000 })).status).toBe(200);
    const fc = await v.factura();
    const nd = await v.http.post('/api/ventas/comprobantes', { ...v.datos({ tipo: 'NOTA_DEBITO', comprobanteAsociadoId: fc.id }), emitir: true });
    expect([nd.status, nd.body.message]).toEqual([400, `Supera el límite de crédito de ${nombre}: deuda $1.210,00 + este comprobante $1.210,00 = $2.420,00 (límite $2.000,00)`]);
  });

  it('E162: el reintento de una emisión con número reservado no vuelve a controlar el crédito', async () => {
    const v = await prepararVentas(app, prisma);
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 2000 })).status).toBe(200);
    const fc = (await v.http.post('/api/ventas/comprobantes', v.datos())).body;
    ArcaSimulado.forzarFalla(v.empresaId, 'SIN_CONEXION');
    expect((await v.http.post(`/api/ventas/comprobantes/${fc.id}/emitir`, {})).status).toBe(502);
    expect(await prisma.comprobanteVenta.findUniqueOrThrow({ where: { id: fc.id } })).toMatchObject({ estado: 'PENDIENTE_CAE', numeroReservado: 1 });
    // El número ya puede estar autorizado en ARCA: bajar el límite no impide resolverlo
    expect((await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { limiteCredito: 100, diasMoraBloqueo: 0 })).status).toBe(200);
    const ok = await v.http.post(`/api/ventas/comprobantes/${fc.id}/emitir`, {});
    expect([ok.status, ok.body.estado, ok.body.numero]).toEqual([201, 'AUTORIZADO', 1]);
  });
});
