import { INestApplication } from '@nestjs/common';
import { ArcaSimuladoCdc } from '../src/arca/arca-simulado-cdc';
import { VerificacionArcaService } from '../src/compras/comprobantes/verificacion-arca.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, datosCompras, limpiarBase, sesionConPlan } from './helpers';

let numero = 5000;

describe('verificación del CAE de compras contra ARCA (E69)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => { ArcaSimuladoCdc.limpiar(); await limpiarBase(prisma); });
  afterAll(async () => app.close());

  async function preparar() {
    const s = await sesionConPlan(app, prisma);
    const d = await datosCompras(prisma, s.empresaId);
    const fc = (extra: Record<string, unknown> = {}) => ({
      terceroId: d.proveedorId, tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: ++numero,
      fechaEmision: '2026-11-07', fechaContable: '2026-11-07', monedaCodigo: 'ARS', totalDeclarado: 1210,
      renglones: [{ origen: 'DIRECTO', descripcion: 'Servicio', cantidad: 1, precioUnitario: 1000, alicuotaIva: 21 }],
      ...extra,
    });
    const PROV = '30700123452';
    const clave = (n: number, tipo = 1) => `${PROV}-${tipo}-1-${n}`;
    const responder = (n: number, r: { resultado: 'A' | 'R' | 'O' | null; mensajes: string[] }) => ArcaSimuladoCdc.responder(s.empresaId, clave(n), r);
    const cargar = async (extra: Record<string, unknown> = {}) => {
      const datos = fc({ codigoAutorizacion: '74123456789012', ...extra });
      return { datos, r: await s.http.post('/api/compras/comprobantes', datos) };
    };
    return { ...s, ...d, fc, responder, cargar, clave };
  }

  it('E69: la factura guarda el código y el modo de autorización', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAI' }));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAI' });
  });

  it('E69: código de 13 dígitos → 400 "El código de autorización tiene 14 dígitos"', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '7412345678901' }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('El código de autorización tiene 14 dígitos');
  });

  it('E69: código sin modo → modo CAE por defecto', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ codigoAutorizacion: '74123456789012' }));
    expect(r.status).toBe(201);
    expect(r.body.modoAutorizacion).toBe('CAE');
  });

  it('E69: el ticket no lleva código → 400 "El ticket no lleva código de autorización"', async () => {
    const { http, fc } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc({ tipo: 'TICKET', letra: null, codigoAutorizacion: '74123456789012' }));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('El ticket no lleva código de autorización');
  });

  it('E69: con respuesta A queda VERIFICADO al guardar', async () => {
    const { cargar, responder } = await preparar();
    responder(numero + 1, { resultado: 'A', mensajes: [] });
    const { r } = await cargar();
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ verificacionArca: 'VERIFICADO' });
    expect(r.body.verificadoEn).toBeTruthy();
  });

  it('E69: con R queda OBSERVADO con el texto de ARCA', async () => {
    const { cargar, responder } = await preparar();
    responder(numero + 1, { resultado: 'R', mensajes: ['(102) El CAE informado no corresponde', '(103) El importe no coincide'] });
    const { r } = await cargar();
    expect(r.body).toMatchObject({ verificacionArca: 'OBSERVADO', verificacionDetalle: '(102) El CAE informado no corresponde · (103) El importe no coincide' });
  });

  it('E69: sin respuesta cargada queda SIN_VERIFICAR "Ambiente simulado: no se consultó a ARCA"', async () => {
    const { cargar } = await preparar();
    const { r } = await cargar();
    expect(r.body).toMatchObject({ verificacionArca: 'SIN_VERIFICAR', verificacionDetalle: 'Ambiente simulado: no se consultó a ARCA' });
  });

  it('E69: sin código queda SIN_VERIFICAR "Falta el código de autorización" y no consulta', async () => {
    const { http, fc, empresaId } = await preparar();
    const r = await http.post('/api/compras/comprobantes', fc());
    expect(r.body).toMatchObject({ verificacionArca: 'SIN_VERIFICAR', verificacionDetalle: 'Falta el código de autorización' });
    expect(ArcaSimuladoCdc.consultas(empresaId)).toEqual([]);
  });

  it('E69: sin conexión guarda igual (201) y queda SIN_VERIFICAR "ARCA no respondió: …"', async () => {
    const { cargar, empresaId } = await preparar();
    ArcaSimuladoCdc.forzarSinConexion(empresaId, true);
    const { r } = await cargar();
    expect(r.status).toBe(201);
    expect(r.body.verificacionArca).toBe('SIN_VERIFICAR');
    expect(r.body.verificacionDetalle).toMatch(/^ARCA no respondió: /);
  });

  it('E69: respuesta sin resultado (error de acceso) → SIN_VERIFICAR "ARCA no respondió: …"', async () => {
    const { cargar, responder } = await preparar();
    responder(numero + 1, { resultado: null, mensajes: ['(502) CUIT no autorizada a utilizar el servicio'] });
    const { r } = await cargar();
    expect(r.body).toMatchObject({ verificacionArca: 'SIN_VERIFICAR', verificacionDetalle: 'ARCA no respondió: (502) CUIT no autorizada a utilizar el servicio' });
  });

  it('E69: HOMOLOGACION sin certificado → 201 y SIN_VERIFICAR con el mensaje del certificado', async () => {
    const { cargar, empresaId } = await preparar();
    await prisma.configArca.upsert({ where: { empresaId }, create: { empresaId, ambiente: 'HOMOLOGACION' }, update: { ambiente: 'HOMOLOGACION' } });
    const { r } = await cargar();
    expect(r.status).toBe(201);
    expect(r.body.verificacionArca).toBe('SIN_VERIFICAR');
    expect(r.body.verificacionDetalle).toMatch(/certificado/i);
  });

  it('E69: lo consultado lleva CUIT sin guiones, código 1 (FA A), total en la moneda (USD 605.00) y receptor 80 + CUIT de la empresa', async () => {
    const { cargar, empresaId } = await preparar();
    await cargar({ monedaCodigo: 'USD', cotizacion: 1450, totalDeclarado: 605, renglones: [{ origen: 'DIRECTO', descripcion: 'Servicio', cantidad: 1, precioUnitario: 500, alicuotaIva: 21 }] });
    expect(ArcaSimuladoCdc.consultas(empresaId)).toEqual([{
      modo: 'CAE', cuitEmisor: '30700123452', ptoVta: 1, cbteTipo: 1, numero, fecha: '20261107', impTotal: '605.00',
      codigo: '74123456789012', docTipoReceptor: 80, docNroReceptor: '30712345671',
    }]);
  });

  it('E69: verificar-arca reintenta y pasa a VERIFICADO; audita VERIFICAR_ARCA', async () => {
    const { cargar, responder, http } = await preparar();
    const { r } = await cargar();
    expect(r.body.verificacionArca).toBe('SIN_VERIFICAR');
    responder(numero, { resultado: 'A', mensajes: [] });
    const v = await http.post(`/api/compras/comprobantes/${r.body.id}/verificar-arca`);
    expect(v.status).toBe(200);
    expect(v.body.verificacionArca).toBe('VERIFICADO');
    const aud = await prisma.auditoria.findMany({ where: { entidadId: r.body.id, accion: 'VERIFICAR_ARCA' }, orderBy: { fecha: 'asc' } });
    expect(aud.at(-1)!.datos).toMatchObject({ estado: 'VERIFICADO' });
  });

  it('E69: corregir el código guarda, audita y vuelve a verificar', async () => {
    const { cargar, responder, http, empresaId } = await preparar();
    const { r } = await cargar();
    responder(numero, { resultado: 'A', mensajes: [] });
    const c = await http.patch(`/api/compras/comprobantes/${r.body.id}/autorizacion`, { codigoAutorizacion: '74123456789099', modoAutorizacion: 'CAEA' });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ codigoAutorizacion: '74123456789099', modoAutorizacion: 'CAEA', verificacionArca: 'VERIFICADO' });
    expect(ArcaSimuladoCdc.consultas(empresaId).at(-1)).toMatchObject({ codigo: '74123456789099', modo: 'CAEA' });
    expect(await prisma.auditoria.count({ where: { entidadId: r.body.id, accion: 'MODIFICAR' } })).toBeGreaterThan(0);
  });

  it('E69: verificar o corregir un anulado, un ticket o un despacho → 400 sin consulta', async () => {
    const { cargar, http, fc, empresaId } = await preparar();
    const { r } = await cargar();
    await http.post(`/api/compras/comprobantes/${r.body.id}/anular`, { motivo: 'Mal cargado' });
    const rt = await http.post('/api/compras/comprobantes', fc({ tipo: 'TICKET', letra: null, totalDeclarado: 1000 }));
    expect(rt.body.message ?? rt.status).toBe(201);
    const ticket = rt.body;
    expect(ticket.verificacionArca).toBeNull();
    const despacho = await http.post('/api/compras/despachos', {
      numeroDespacho: '26001IC04012345K', fechaEmision: '2026-11-07', renglones: [{ base: 1000, alicuotaIva: 21 }], totalDeclarado: 210,
    });
    expect(despacho.status).toBe(201);
    expect(despacho.body.verificacionArca).toBeNull();
    const antes = ArcaSimuladoCdc.consultas(empresaId).length;
    for (const id of [r.body.id, ticket.id, despacho.body.id]) {
      expect((await http.post(`/api/compras/comprobantes/${id}/verificar-arca`)).status).toBe(400);
      expect((await http.patch(`/api/compras/comprobantes/${id}/autorizacion`, { codigoAutorizacion: '74123456789012', modoAutorizacion: 'CAE' })).status).toBe(400);
    }
    expect(ArcaSimuladoCdc.consultas(empresaId).length).toBe(antes);
  });

  it('E69: filtro verificacion=OBSERVADO', async () => {
    const { cargar, responder, http } = await preparar();
    responder(numero + 1, { resultado: 'R', mensajes: ['(102) No corresponde'] });
    const obs = (await cargar()).r.body;
    await cargar();
    const l = (await http.get('/api/compras/comprobantes?verificacion=OBSERVADO')).body;
    expect(l.items.map((x: { id: string }) => x.id)).toEqual([obs.id]);
    expect(l.items[0].verificacionArca).toBe('OBSERVADO');
  });

  it('E69 fix: si falla la verificación después del alta, igual responde 201 con el comprobante', async () => {
    const { cargar } = await preparar();
    const espia = jest.spyOn(app.get(VerificacionArcaService), 'verificarAlGuardar').mockRejectedValueOnce(new Error('se cortó la base'));
    const { r } = await cargar();
    espia.mockRestore();
    expect(r.status).toBe(201);
    expect(r.body.id).toBeTruthy();
  });

  it('E69 fix: una verificación que llega después de corregir el código no pisa el resultado nuevo', async () => {
    const { cargar, responder, http, empresaId } = await preparar();
    const { r } = await cargar();
    responder(numero, { resultado: 'R', mensajes: ['(102) No corresponde'] });
    // Mientras ARCA responde la verificación con el código viejo, otro usuario lo corrige
    ArcaSimuladoCdc.antesDeResponder(empresaId, async () => {
      await prisma.comprobanteCompra.update({ where: { id: r.body.id }, data: { codigoAutorizacion: '74123456789099', verificacionArca: 'VERIFICADO', verificacionDetalle: null } });
    });
    await http.post(`/api/compras/comprobantes/${r.body.id}/verificar-arca`);
    expect(await prisma.comprobanteCompra.findUniqueOrThrow({ where: { id: r.body.id } })).toMatchObject({ codigoAutorizacion: '74123456789099', verificacionArca: 'VERIFICADO' });
  });
});
