import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransporteCorreo, TransporteMemoria } from '../src/correo/transporte';
import { EnviosProgramadosService } from '../src/informes/envios/envios.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { escenarioInformes } from './helpers-informes';

describe('E80: envíos programados de informes', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transporte: TransporteMemoria;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    transporte = app.get(TransporteCorreo) as TransporteMemoria;
  });
  beforeEach(async () => { await limpiarBase(prisma); transporte.enviados.length = 0; transporte.fallarPara.clear(); transporte.fallaConexion = false; });
  afterAll(async () => app.close());

  const base = { nombre: 'Ventas del mes', informe: 'VENTAS', agrupar: 'cliente', periodo: 'MES_ACTUAL', formato: 'xlsx', frecuencia: 'MENSUAL', dia: 1, destinatarios: ['direccion@demo.com', 'socio@demo.com'] };
  const escenario = async (configurar = true) => {
    const e = await escenarioInformes(app, prisma);
    if (configurar) await e.http.put('/api/correo/configuracion', { servidor: 'smtp.prueba.local', puerto: 587, seguro: false, usuario: 'u', clave: 'c', remitenteNombre: 'Informes', remitenteEmail: 'informes@demo.com', asunto: 'x', cuerpo: 'y' });
    return e;
  };
  const procesar = (hoy: string) => app.get(EnviosProgramadosService).procesarPendientes(hoy);

  it('alta con validaciones y primer envío calculado', async () => {
    const e = await escenario();
    const mal = await e.http.post('/api/informes/envios', { ...base, dia: 31 });
    expect([mal.status, JSON.stringify(mal.body)]).toEqual([400, expect.stringContaining('Indique el día del mes (1 a 28)')]);
    const sinDest = await e.http.post('/api/informes/envios', { ...base, destinatarios: [] });
    expect(JSON.stringify(sinDest.body)).toContain('Indique entre 1 y 10 destinatarios');
    const hoyMal = await e.http.post('/api/informes/envios', { ...base, informe: 'ROTACION', moneda: 'HOY' });
    expect(JSON.stringify(hoyMal.body)).toContain('La moneda de hoy solo aplica a ventas y márgenes');
    const r = await e.http.post('/api/informes/envios', base);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ nombre: 'Ventas del mes', activo: true, ultimoEnvio: null });
    expect(r.body.proximoEnvio.slice(8, 10)).toBe('01');
    expect((await e.http.get('/api/informes/envios')).body).toHaveLength(1);
  });

  it('enviar ahora manda el Excel a todos los destinatarios y registra el envío', async () => {
    const e = await escenario();
    const env = (await e.http.post('/api/informes/envios', { ...base, periodo: 'ULTIMOS_30', moneda: 'USD' })).body;
    await e.cotizacionUsd('2026-11-01', 100);
    const r = await e.http.post(`/api/informes/envios/${env.id}/enviar`);
    expect([r.status, r.body]).toEqual([201, { enviado: true }]);
    const [m] = transporte.enviados;
    expect(m.para).toBe('direccion@demo.com, socio@demo.com');
    expect(m.asunto).toMatch(/^Ventas del mes — /);
    expect(m.adjuntos[0].nombre).toMatch(/^ventas-.*\.xlsx$/);
    const guardado = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: env.id } });
    expect(guardado.ultimoEnvio).not.toBeNull();
    expect(guardado.proximoEnvio.toISOString()).toBe(new Date(env.proximoEnvio).toISOString());
  });

  it('el proceso manda los vencidos una sola vez y avanza el próximo envío', async () => {
    const e = await escenario();
    const env = (await e.http.post('/api/informes/envios', { ...base, frecuencia: 'SEMANAL', dia: 1, periodo: 'MES_ANTERIOR', formato: 'pdf', informe: 'ANTIGUEDAD_CLIENTES', agrupar: null })).body;
    await prisma.envioProgramado.update({ where: { id: env.id }, data: { proximoEnvio: new Date('2026-12-14T00:00:00Z') } });
    expect(await procesar('2026-12-13')).toEqual({ enviados: 0 });
    const vieja = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: env.id } });
    expect(await procesar('2026-12-14')).toEqual({ enviados: 1 });
    // Otro servidor que leyó antes de la toma: no lo vuelve a mandar
    const lectura = jest.spyOn(prisma.envioProgramado, 'findMany').mockResolvedValueOnce([vieja]);
    expect(await procesar('2026-12-14')).toEqual({ enviados: 0 });
    lectura.mockRestore();
    expect(transporte.enviados).toHaveLength(1);
    expect(transporte.enviados[0].texto).toContain('al 30/11/2026');
    expect(transporte.enviados[0].adjuntos[0].nombre).toMatch(/\.pdf$/);
    expect((await prisma.envioProgramado.findUniqueOrThrow({ where: { id: env.id } })).proximoEnvio.toISOString().slice(0, 10)).toBe('2026-12-21');
    // Pausado: no sale
    await e.http.put(`/api/informes/envios/${env.id}`, { ...base, frecuencia: 'SEMANAL', dia: 1, periodo: 'MES_ANTERIOR', formato: 'pdf', informe: 'ANTIGUEDAD_CLIENTES', agrupar: null, activo: false });
    expect(await procesar('2026-12-21')).toEqual({ enviados: 0 });
  });

  it('errores: creador sin permiso y correo sin configurar quedan guardados y el próximo avanza', async () => {
    const e = await escenario(false);
    const env = (await e.http.post('/api/informes/envios', { ...base, frecuencia: 'DIARIA', dia: null })).body;
    await prisma.envioProgramado.update({ where: { id: env.id }, data: { proximoEnvio: new Date('2026-12-13T00:00:00Z') } });
    await procesar('2026-12-13');
    let g = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: env.id } });
    expect(g.ultimoError).toBe('Configure el correo de la empresa');
    expect(g.proximoEnvio.toISOString().slice(0, 10)).toBe('2026-12-14');
    const ahora = await e.http.post(`/api/informes/envios/${env.id}/enviar`);
    expect([ahora.status, ahora.body.message]).toEqual([400, 'Configure el correo de la empresa']);
    // Lo creó otro usuario que después perdió el acceso
    const otro = await otroUsuario(app, prisma, e.empresaId, ['informes.ver', 'informes.programar']);
    const suyo = (await otro.http.post('/api/informes/envios', { ...base, frecuencia: 'DIARIA', dia: null })).body;
    const creador = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: suyo.id } });
    await prisma.usuarioEmpresa.update({ where: { usuarioId_empresaId: { usuarioId: creador.creadoPor, empresaId: e.empresaId } }, data: { activo: false } });
    const r = await e.http.post(`/api/informes/envios/${suyo.id}/enviar`);
    expect(r.body.message).toBe('El usuario que programó el envío ya no puede ver informes');
    g = await prisma.envioProgramado.findUniqueOrThrow({ where: { id: suyo.id } });
    expect(g.ultimoError).toBe('El usuario que programó el envío ya no puede ver informes');
    expect(transporte.enviados).toHaveLength(0);
  });

  it('permiso y aislamiento entre empresas', async () => {
    const e = await escenario();
    const env = (await e.http.post('/api/informes/envios', base)).body;
    const lector = await otroUsuario(app, prisma, e.empresaId, ['informes.ver']);
    expect((await lector.http.get('/api/informes/envios')).status).toBe(403);
    const otra = await escenarioInformes(app, prisma);
    expect((await otra.http.put(`/api/informes/envios/${env.id}`, base)).status).toBe(404);
    expect((await otra.http.post(`/api/informes/envios/${env.id}/enviar`)).status).toBe(404);
    expect((await otra.http.get('/api/informes/envios')).body).toHaveLength(0);
    expect((await e.http.delete(`/api/informes/envios/${env.id}`)).status).toBe(200);
  });

  it('revisión E80: permisos de quien edita, reactivación, fila dañada y agrupar sin sentido', async () => {
    const e = await escenario();
    // Programar sin poder ver informes: 403
    const soloProgramar = await otroUsuario(app, prisma, e.empresaId, ['informes.programar']);
    expect((await soloProgramar.http.post('/api/informes/envios', base)).status).toBe(403);
    // Quien modifica pasa a ser el responsable del envío
    const env = (await e.http.post('/api/informes/envios', base)).body;
    const editor = await otroUsuario(app, prisma, e.empresaId, ['informes.ver', 'informes.programar']);
    expect((await editor.http.put(`/api/informes/envios/${env.id}`, { ...base, destinatarios: ['otro@demo.com'] })).status).toBe(200);
    expect((await prisma.envioProgramado.findUniqueOrThrow({ where: { id: env.id } })).creadoPor).toBe(editor.usuario.id);
    // Al editor le sacan informes.ver: el envío ya no sale
    const acceso = await prisma.usuarioEmpresa.findUniqueOrThrow({ where: { usuarioId_empresaId: { usuarioId: editor.usuario.id, empresaId: e.empresaId } } });
    await prisma.rol.update({ where: { id: acceso.rolId }, data: { permisos: ['informes.programar'] } });
    expect((await e.http.post(`/api/informes/envios/${env.id}/enviar`)).body.message).toBe('El usuario que programó el envío ya no puede ver informes');
    // Reactivar un envío pausado no lo manda con una fecha vieja
    await e.http.put(`/api/informes/envios/${env.id}`, { ...base, activo: false });
    await prisma.envioProgramado.update({ where: { id: env.id }, data: { proximoEnvio: new Date('2026-01-01T00:00:00Z') } });
    const re = (await e.http.put(`/api/informes/envios/${env.id}`, { ...base, activo: true })).body;
    expect(re.proximoEnvio.slice(0, 10) > '2026-01-01').toBe(true);
    // agrupar no aplica a la rotación
    const rot = (await e.http.post('/api/informes/envios', { ...base, informe: 'ROTACION', agrupar: 'cliente' })).body;
    expect(rot.agrupar).toBeNull();
    // Una fila dañada no frena a las demás
    const malo = (await e.http.post('/api/informes/envios', { ...base, frecuencia: 'DIARIA', dia: null })).body;
    await prisma.envioProgramado.update({ where: { id: malo.id }, data: { frecuencia: 'MENSUAL', dia: 99, proximoEnvio: new Date('2026-12-01T00:00:00Z') } });
    await prisma.envioProgramado.update({ where: { id: rot.id }, data: { proximoEnvio: new Date('2026-12-13T00:00:00Z') } });
    await prisma.envioProgramado.update({ where: { id: env.id }, data: { activo: false } });
    transporte.enviados.length = 0;
    expect(await procesar('2026-12-13')).toEqual({ enviados: 1 });
  });
});
