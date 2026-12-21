import { INestApplication } from '@nestjs/common';
import { TransporteCorreo, TransporteMemoria } from '../src/correo/transporte';
import { ASUNTO_COMPROBANTE, CUERPO_COMPROBANTE } from '../src/correo/plantilla';
import { PrismaService } from '../src/prisma/prisma.service';
import { DESCRIPCIONES } from '../src/tesoreria/operaciones/consultas.service';
import { ORIGEN_RENDICION } from '../src/tesoreria/operaciones/fondos-fijos.service';
import { ORIGEN_PAGO_CARGAS, ORIGEN_PAGO_SUELDOS } from '../src/sueldos/pagos.service';
import { crearApp, limpiarBase, otroUsuario, sesion } from './helpers';

/** Entrega 120: pulido de correo y tarjetas. */
describe('pulido correo y tarjetas (120)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transporte: TransporteMemoria;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    transporte = app.get(TransporteCorreo) as TransporteMemoria;
  });
  beforeEach(async () => { await limpiarBase(prisma); transporte.enviados.length = 0; });
  afterAll(async () => app.close());

  const config = { servidor: 'smtp.prueba.local', puerto: 587, seguro: false, usuario: 'u', clave: 'c', remitenteNombre: 'Ventas', remitenteEmail: 'ventas@demo.com', asunto: 'Resumen', cuerpo: 'Hola' };

  it('un PUT sin los campos nuevos no los resetea y la plantilla de fábrica no se congela', async () => {
    const { http, empresa } = await sesion(app, prisma, { permisos: ['correo.configurar'] });
    const empresaId = empresa.id;
    expect((await http.put('/api/correo/configuracion', { ...config, confirmacionLectura: true, pausaMasivoSeg: 3, asuntoRecibo: 'Mi recibo' })).status).toBe(200);
    const r = await http.put('/api/correo/configuracion', { ...config, asuntoComprobante: ASUNTO_COMPROBANTE });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ confirmacionLectura: true, pausaMasivoSeg: 3, asuntoRecibo: 'Mi recibo', asuntoComprobante: ASUNTO_COMPROBANTE });
    const db = await prisma.configCorreo.findFirstOrThrow({ where: { empresaId } });
    expect(db.asuntoComprobante).toBeNull();
  });

  it('E124: la plantilla de fábrica con saltos CRLF no se congela y la clave vacía conserva la guardada', async () => {
    const { http, empresa } = await sesion(app, prisma, { permisos: ['correo.configurar'] });
    expect((await http.put('/api/correo/configuracion', config)).status).toBe(200);
    const antes = (await prisma.configCorreo.findFirstOrThrow({ where: { empresaId: empresa.id } })).claveCifrada;
    const r = await http.put('/api/correo/configuracion', { ...config, clave: '', cuerpoComprobante: CUERPO_COMPROBANTE.replace(/\n/g, '\r\n') });
    expect(r.status).toBe(200);
    const db = await prisma.configCorreo.findFirstOrThrow({ where: { empresaId: empresa.id } });
    expect([db.cuerpoComprobante, db.claveCifrada]).toEqual([null, antes]);
  });

  it('el acuse de lectura no se pide en los correos de prueba', async () => {
    const { http } = await sesion(app, prisma, { permisos: ['correo.configurar'] });
    await http.put('/api/correo/configuracion', { ...config, confirmacionLectura: true });
    expect((await http.post('/api/correo/prueba', { destinatario: 'a@b.com' })).status).toBe(201);
    expect(transporte.enviados[0].encabezados).toBeUndefined();
  });

  it('con venta.ver los enviados no muestran pruebas ni informes ni el error SMTP', async () => {
    const { http, empresa } = await sesion(app, prisma, { permisos: ['correo.configurar'] });
    const empresaId = empresa.id;
    const base = { empresaId, destinatario: 'x@y.com', asunto: 'A' };
    await prisma.correoEnviado.createMany({ data: [
      { ...base, tipo: 'PRUEBA', estado: 'ENVIADO' },
      { ...base, tipo: 'INFORME', estado: 'ENVIADO' },
      { ...base, tipo: 'COMPROBANTE', estado: 'ERROR', error: 'No se pudo enviar el mail: 535 auth failed for u@smtp' },
    ] });
    expect((await http.get('/api/correo/enviados')).body.total).toBe(3);
    const ventas = await otroUsuario(app, prisma, empresaId, ['venta.ver']);
    const r = (await ventas.http.get('/api/correo/enviados')).body as { total: number; items: { tipo: string; error: string | null }[] };
    expect(r.total).toBe(1);
    expect(r.items[0]).toMatchObject({ tipo: 'COMPROBANTE', error: 'No se pudo enviar el mail' });
    expect((await ventas.http.get('/api/correo/enviados?tipo=PRUEBA')).body.total).toBe(0);
  });

  it('los movimientos de fondo fijo y de sueldos tienen descripción en tesorería', () => {
    for (const o of [ORIGEN_RENDICION, ORIGEN_PAGO_SUELDOS, ORIGEN_PAGO_CARGAS]) expect(DESCRIPCIONES[o]).toBeTruthy();
  });
});
