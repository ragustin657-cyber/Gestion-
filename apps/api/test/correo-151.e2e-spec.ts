import { INestApplication } from '@nestjs/common';
import { TransporteCorreo, TransporteMemoria } from '../src/correo/transporte';
import { EnviosProgramadosService } from '../src/informes/envios/envios.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararVentas } from './helpers-ventas';

/** E151: una corrida programada de resúmenes en curso no se superpone con «enviar ahora» ni con otra corrida. */
describe('correo: corridas del programador de resúmenes (E151)', () => {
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

  const config = { servidor: 'smtp.prueba.local', puerto: 587, seguro: false, usuario: 'u', clave: 'c', remitenteNombre: 'Ventas Demo', remitenteEmail: 'ventas@demo.com', asunto: 'Resumen - {empresa}', cuerpo: 'Hola {cliente}' };
  const prog = { nombre: 'Resúmenes semanales', informe: 'RESUMENES_CUENTA', periodo: 'MES_ACTUAL', formato: 'pdf', frecuencia: 'SEMANAL', dia: 1, destinatarios: ['cobranzas@demo.com'] };

  it('mientras el programador manda un resumen, «enviar ahora» se rechaza y no sale dos veces', async () => {
    const v = await prepararVentas(app, prisma);
    expect((await v.http.put('/api/correo/configuracion', config)).status).toBe(200);
    await v.http.patch(`/api/terceros/${v.clienteRI.id}`, { email: 'compras@norte.com' });
    await v.factura({ fecha: '2026-11-02', fechaVencimiento: '2026-11-05' });
    const env = (await v.http.post('/api/informes/envios', prog)).body as { id: string };
    let soltar: () => void = () => {};
    const compuerta = new Promise<void>((r) => { soltar = r; });
    let entro: () => void = () => {};
    const adentro = new Promise<void>((r) => { entro = r; });
    const original = transporte.enviar.bind(transporte);
    const espia = jest.spyOn(transporte, 'enviar').mockImplementation(async (s, m) => { entro(); await compuerta; return original(s, m); });
    const envios = app.get(EnviosProgramadosService);
    try {
      const corrida = envios.procesarPendientes('2027-12-31');
      await adentro;
      const r = await v.http.post(`/api/informes/envios/${env.id}/enviar`);
      expect([r.status, r.body.message]).toEqual([400, 'El envío ya está en curso']);
      soltar();
      expect(await corrida).toEqual({ enviados: 1 });
    } finally {
      soltar();
      await envios.esperar(env.id);
      espia.mockRestore();
    }
    expect(transporte.enviados.map((m) => m.para)).toEqual(['compras@norte.com', 'cobranzas@demo.com']);
  });
});
