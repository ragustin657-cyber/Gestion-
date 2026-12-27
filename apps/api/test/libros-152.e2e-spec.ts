import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesion } from './helpers';

/** Entrega 152: los libros exportados y el libro IVA compras piden el período. */
describe('libros con período obligatorio (E152)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  it('exportar el Libro Diario sin desde o hasta da 400; con el período sale el archivo', async () => {
    const { http } = await sesion(app, prisma, { superadmin: true });
    for (const u of ['/api/contabilidad/diario?formato=xlsx', '/api/contabilidad/diario?formato=pdf&desde=2026-11-01', '/api/contabilidad/diario?formato=xlsx&hasta=2026-11-30']) {
      const r = await http.get(u);
      expect([u, r.status, r.body.message]).toEqual([u, 400, 'Indique las fechas desde y hasta']);
    }
    const inv = await http.get('/api/contabilidad/diario?formato=xlsx&desde=2026-12-01&hasta=2026-11-30');
    expect([inv.status, inv.body.message]).toEqual([400, 'La fecha desde no puede ser posterior a la fecha hasta']);
    expect((await http.get('/api/contabilidad/diario?formato=xlsx&desde=2026-11-01&hasta=2026-11-30')).status).toBe(200);
    // La consulta en pantalla sigue paginada y sin fechas obligatorias
    expect((await http.get('/api/contabilidad/diario')).status).toBe(200);
  });

  it('el libro IVA compras pide desde y hasta, también en Excel', async () => {
    const { http } = await sesion(app, prisma, { superadmin: true });
    for (const u of ['/api/compras/libro-iva', '/api/compras/libro-iva?desde=2026-11-01', '/api/compras/libro-iva?hasta=2026-11-30&formato=xlsx']) {
      const r = await http.get(u);
      expect([u, r.status, r.body.message]).toEqual([u, 400, 'Indique las fechas desde y hasta']);
    }
    const inv = await http.get('/api/compras/libro-iva?desde=2026-12-01&hasta=2026-11-30');
    expect([inv.status, inv.body.message]).toEqual([400, 'La fecha desde no puede ser posterior a la fecha hasta']);
    expect((await http.get('/api/compras/libro-iva?desde=2026-11-01&hasta=2026-11-30')).status).toBe(200);
  });
});
