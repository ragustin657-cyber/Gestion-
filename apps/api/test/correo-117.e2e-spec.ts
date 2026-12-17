import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TransporteCorreo, TransporteMemoria } from '../src/correo/transporte';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { prepararVentas } from './helpers-ventas';

/** Entrega 117: facturas y recibos por mail, registro de envíos y confirmación de lectura. */
describe('correo (117)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transporte: TransporteMemoria;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    transporte = app.get(TransporteCorreo) as TransporteMemoria;
  });
  beforeEach(async () => { await limpiarBase(prisma); transporte.enviados.length = 0; transporte.fallarPara.clear(); transporte.fallaConexion = false; transporte.intentos = 0; delete process.env.URL_PUBLICA; });
  afterAll(async () => app.close());

  const config = { servidor: 'smtp.prueba.local', puerto: 587, seguro: false, usuario: 'u', clave: 'c', remitenteNombre: 'Ventas Demo', remitenteEmail: 'ventas@demo.com', asunto: 'Resumen - {empresa}', cuerpo: 'Hola {cliente}' };
  const escenario = async (extra: Record<string, unknown> = {}) => {
    const v = await prepararVentas(app, prisma);
    const c = await v.http.put('/api/correo/configuracion', { ...config, ...extra });
    if (c.status !== 200) throw new Error(JSON.stringify(c.body));
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { email: 'compras@norte.com' });
    const recibo = async (fc: { id: string }, importe: number) => {
      const r = await v.http.post('/api/ventas/recibos', {
        terceroId: v.clienteRI.id, fecha: '2026-11-06', puntoVentaId: v.puntoVenta.id, cajaId: v.caja.id, efectivo: { importe }, cheques: [], transferencias: [], retenciones: [], aplicaciones: [{ comprobanteId: fc.id, importe }],
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      return r.body as { id: string; numero: number };
    };
    return { ...v, recibo };
  };

  it('configuración: plantillas por defecto de comprobantes y recibos, lectura y pausa', async () => {
    const v = await prepararVentas(app, prisma);
    const c = (await v.http.get('/api/correo/configuracion')).body;
    expect(c.asuntoComprobante).toBe('{comprobante} - {empresa}');
    expect(c.cuerpoRecibo).toContain('{recibo}');
    expect([c.confirmacionLectura, c.pausaMasivoSeg]).toEqual([false, 0]);
    const mal = await v.http.put('/api/correo/configuracion', { ...config, pausaMasivoSeg: 11 });
    expect(mal.status).toBe(400);
  });

  it('factura por mail: PDF adjunto, plantilla y registro', async () => {
    const x = await escenario({ asuntoComprobante: '{comprobante} - {empresa}', cuerpoComprobante: 'Hola {cliente}: adjuntamos {comprobante} por {total}, vence {vencimiento}.' });
    const fc = await x.factura({ fecha: '2026-11-02', fechaVencimiento: '2026-12-01' });
    const r = await x.http.post(`/api/ventas/comprobantes/${fc.id}/mail`, {});
    expect([r.status, r.body.destinatario]).toEqual([201, 'compras@norte.com']);
    const [m] = transporte.enviados;
    expect(m.asunto).toMatch(/^Factura A 0001-00000001 - /);
    expect(m.texto).toBe('Hola Distribuidora Norte SA: adjuntamos Factura A 0001-00000001 por $ 1.210,00, vence 01/12/2026.');
    expect(m.adjuntos[0].nombre).toMatch(/\.pdf$/);
    expect(m.adjuntos[0].contenido.subarray(0, 4).toString()).toBe('%PDF');
    const reg = (await x.http.get('/api/correo/enviados')).body as { items: { tipo: string; destinatario: string; estado: string; origenId: string; leidoEn: string | null }[] };
    expect(reg.items.map((e) => [e.tipo, e.destinatario, e.estado, e.origenId])).toEqual([['COMPROBANTE', 'compras@norte.com', 'ENVIADO', fc.id]]);
    // Sin CAE no sale
    const borrador = await x.http.post('/api/ventas/comprobantes', x.datos({}));
    const sin = await x.http.post(`/api/ventas/comprobantes/${borrador.body.id}/mail`, {});
    expect([sin.status, sin.body.message]).toEqual([400, 'El comprobante no tiene CAE']);
  });

  it('un rechazo del servidor queda registrado como error', async () => {
    const x = await escenario();
    const fc = await x.factura();
    transporte.fallarPara.add('otro@norte.com');
    const r = await x.http.post(`/api/ventas/comprobantes/${fc.id}/mail`, { destinatario: 'otro@norte.com' });
    expect(r.status).toBe(400);
    const reg = (await x.http.get('/api/correo/enviados').query({ tipo: 'COMPROBANTE' })).body.items as { estado: string; error: string }[];
    expect(reg.map((e) => e.estado)).toEqual(['ERROR']);
    expect(reg[0].error).toContain('550');
  });

  it('recibo: PDF y mail', async () => {
    const x = await escenario();
    const fc = await x.factura();
    const rc = await x.recibo(fc, 1210);
    const pdf = await request(app.getHttpServer()).get(`/api/ventas/recibos/${rc.id}/pdf`).set('Authorization', `Bearer ${x.token}`).buffer(true).parse((res, cb) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => cb(null, Buffer.concat(partes)));
    });
    expect([pdf.status, pdf.headers['content-type']]).toEqual([200, 'application/pdf']);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    const r = await x.http.post(`/api/ventas/recibos/${rc.id}/mail`, {});
    expect(r.status).toBe(201);
    const [m] = transporte.enviados;
    expect(m.asunto).toMatch(/^Recibo 0001-00000001 - /);
    expect(m.adjuntos[0].nombre).toBe('recibo-0001-00000001.pdf');
  });

  it('masivo de comprobantes: omite sin email y corta si se cae el servidor', async () => {
    const x = await escenario();
    const a = await x.factura();
    const b = await x.factura();
    const sinMail = (await x.http.post('/api/terceros', { esCliente: true, razonSocial: 'Sin Mail SA', cuit: '30-71234567-1', condicionIva: 'RESPONSABLE_INSCRIPTO' })).body as { id: string };
    const c = await x.factura({ terceroId: sinMail.id });
    const r = await x.http.post('/api/ventas/comprobantes/mail-masivo', { ids: [a.id, b.id, c.id] });
    expect(r.status).toBe(201);
    expect(r.body.enviados.length).toBe(2);
    expect(r.body.omitidos.map((o: { motivo: string }) => o.motivo)).toEqual(['El cliente no tiene email']);
    transporte.fallaConexion = true;
    const r2 = await x.http.post('/api/ventas/comprobantes/mail-masivo', { ids: [a.id, b.id] });
    expect(r2.body.omitidos.map((o: { motivo: string }) => o.motivo)).toEqual(['No se pudo conectar con el servidor de correo', 'No se pudo conectar con el servidor de correo']);
    expect(transporte.intentos).toBe(3);
    expect((await x.http.post('/api/ventas/comprobantes/mail-masivo', { ids: Array.from({ length: 51 }, () => a.id) })).status).toBe(201);
  });

  it('confirmación de lectura: acuse por encabezado y píxel con URL pública', async () => {
    process.env.URL_PUBLICA = 'https://erp.ejemplo.com';
    const x = await escenario({ confirmacionLectura: true });
    const fc = await x.factura();
    await x.http.post(`/api/ventas/comprobantes/${fc.id}/mail`, {});
    const [m] = transporte.enviados;
    expect(m.encabezados).toEqual({ 'Disposition-Notification-To': 'ventas@demo.com' });
    const token = /\/api\/correo\/leido\/([0-9a-f]{64})\.gif/.exec(m.html ?? '')![1];
    expect(m.html).toContain('https://erp.ejemplo.com/api/correo/leido/');
    const px = await request(app.getHttpServer()).get(`/api/correo/leido/${token}.gif`);
    expect([px.status, px.headers['content-type']]).toEqual([200, 'image/gif']);
    const reg = (await x.http.get('/api/correo/enviados')).body.items as { leidoEn: string | null }[];
    expect(reg[0].leidoEn).not.toBeNull();
    // Un token desconocido responde igual
    const otro = await request(app.getHttpServer()).get(`/api/correo/leido/${'0'.repeat(64)}.gif`);
    expect(otro.status).toBe(200);
    // Sin confirmación: ni encabezado ni píxel
    await x.http.put('/api/correo/configuracion', { ...config, confirmacionLectura: false });
    await x.http.post(`/api/ventas/comprobantes/${fc.id}/mail`, {});
    expect([transporte.enviados[1].encabezados, transporte.enviados[1].html]).toEqual([undefined, undefined]);
  });

  it('envío programado de resúmenes: a cada cliente con saldo vencido y email, con aviso a los destinatarios', async () => {
    const x = await escenario();
    await x.factura({ fecha: '2026-11-02', fechaVencimiento: '2026-11-05' });
    const prog = { nombre: 'Resúmenes semanales', informe: 'RESUMENES_CUENTA', periodo: 'MES_ACTUAL', formato: 'pdf', frecuencia: 'SEMANAL', dia: 1, destinatarios: ['cobranzas@demo.com'] };
    const env = await x.http.post('/api/informes/envios', prog);
    expect(env.status).toBe(201);
    const r = await x.http.post(`/api/informes/envios/${env.body.id}/enviar`);
    expect([r.status, r.body]).toEqual([201, { enviado: true }]);
    const [resumen, aviso] = transporte.enviados;
    expect([resumen.para, resumen.adjuntos[0].contenido.subarray(0, 4).toString()]).toEqual(['compras@norte.com', '%PDF']);
    expect(aviso.para).toBe('cobranzas@demo.com');
    expect(aviso.asunto).toMatch(/^Resúmenes semanales — /);
    expect(aviso.texto).toContain('Resúmenes enviados: 1');
    expect(aviso.texto).toContain('Omitidos: 0');
    const reg = (await x.http.get('/api/correo/enviados?tipo=RESUMEN_CUENTA')).body.items as { destinatario: string }[];
    expect(reg.map((e) => e.destinatario)).toEqual(['compras@norte.com']);
    // Sin email el cliente queda omitido con el motivo
    await x.http.patch(`/api/terceros/${x.clienteRI.id}`, { email: '' });
    transporte.enviados.length = 0;
    await x.http.post(`/api/informes/envios/${env.body.id}/enviar`);
    expect(transporte.enviados).toHaveLength(1);
    expect(transporte.enviados[0].texto).toContain('Omitidos: 1');
    expect(transporte.enviados[0].texto).toContain('Distribuidora Norte SA: Sin email');
    // Programarlo requiere gestionar cobranzas; si quien lo programó lo pierde, el envío falla
    const sin = await otroUsuario(app, prisma, x.empresaId, ['informes.ver', 'informes.programar']);
    const no = await sin.http.post('/api/informes/envios', prog);
    expect([no.status, no.body.message]).toEqual([403, 'Programar resúmenes de cuenta requiere el permiso de gestionar cobranzas']);
    const con = await otroUsuario(app, prisma, x.empresaId, ['informes.ver', 'informes.programar', 'cobranzas.gestionar']);
    const suyo = (await con.http.post('/api/informes/envios', prog)).body;
    const creador = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: suyo.id } });
    const acceso = await prisma.usuarioEmpresa.findUniqueOrThrow({ where: { usuarioId_empresaId: { usuarioId: creador.creadoPor, empresaId: x.empresaId } } });
    await prisma.rol.update({ where: { id: acceso.rolId }, data: { permisos: ['informes.ver', 'informes.programar'] } });
    const f = await x.http.post(`/api/informes/envios/${suyo.id}/enviar`);
    expect([f.status, f.body.message]).toEqual([400, 'El usuario que programó el envío ya no puede gestionar cobranzas']);
  });
});
