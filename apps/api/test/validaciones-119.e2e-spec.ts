import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesion } from './helpers';

/** Entrega 119: parámetros inválidos responden 400, no 500. */
describe('validación de entradas (119)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('parámetros de consulta inválidos dan 400', async () => {
    const { http } = await sesion(app, prisma, { superadmin: true });
    const urls = [
      '/api/sueldos/cargas-sociales/pagos?anio=2026&mes=abc',
      '/api/sueldos/cargas-sociales?anio=x&mes=1',
      '/api/pagos/ordenes?desde=xx',
      '/api/pagos/ordenes?terceroId=xx',
      '/api/compras/ordenes?desde=2026-13-45',
      '/api/compras/comprobantes?terceroId=nada',
      '/api/auditoria?desde=nada',
      '/api/stock/documentos?desde=zz',
      '/api/tesoreria/cupones?desde=zz',
      '/api/contabilidad/estados/completo?ejercicioId=xx',
      '/api/contabilidad/diario?formato=xlsx',
      '/api/contabilidad/diario?formato=pdf&desde=2026-02-30',
      '/api/contabilidad/mayor?formato=pdf',
      '/api/contabilidad/sumas-saldos?formato=xlsx',
    ];
    const r: string[] = [];
    for (const u of urls) r.push(`${(await http.get(u)).status} ${u}`);
    expect(r.filter((x) => x.startsWith('5'))).toEqual([]);
  });

  it('fechas inexistentes dan 400', async () => {
    const { http } = await sesion(app, prisma, { superadmin: true });
    const casos: [string, Record<string, unknown>][] = [
      ['/api/sueldos/feriados', { fecha: '2026-02-30', descripcion: 'X' }],
      ['/api/cotizaciones', { monedaCodigo: 'USD', fecha: '2026-02-30', valor: 1000 }],
      ['/api/tesoreria/cupones/00000000-0000-4000-8000-000000000000/contracargo', { fecha: '2026-02-31', motivo: 'x' }],
    ];
    for (const [u, d] of casos) {
      const r = await http.post(u, d);
      expect([u, r.status, r.body.message]).toEqual([u, 400, 'Fecha inválida']);
    }
  });
});
