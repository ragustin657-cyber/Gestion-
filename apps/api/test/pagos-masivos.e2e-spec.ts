import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';

const CBU = '2850590940090418135201';

describe('pagos masivos (E65)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  describe('CBU del proveedor', () => {
    it('guarda CBU y alias válidos', async () => {
      const p = await prepararPagos(app, prisma);
      const r = await p.http.patch(`/api/terceros/${p.proveedorId}`, { cbu: '2850 5909 4009 0418 1352 01', alias: 'PROVEEDOR.PAGOS' });
      expect(r.status).toBe(200);
      const g = await p.http.get(`/api/terceros/${p.proveedorId}`);
      expect(g.body).toMatchObject({ cbu: CBU, alias: 'PROVEEDOR.PAGOS' });
      // Vacío lo borra
      await p.http.patch(`/api/terceros/${p.proveedorId}`, { cbu: '', alias: null });
      expect((await p.http.get(`/api/terceros/${p.proveedorId}`)).body).toMatchObject({ cbu: null, alias: null });
    });

    it('rechaza un CBU con dígito verificador erróneo y un alias corto', async () => {
      const p = await prepararPagos(app, prisma);
      const r = await p.http.patch(`/api/terceros/${p.proveedorId}`, { cbu: '2850590940090418135202' });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toContain('El CBU no es válido');
      const a = await p.http.patch(`/api/terceros/${p.proveedorId}`, { alias: 'ab' });
      expect(a.status).toBe(400);
      expect(JSON.stringify(a.body)).toContain('El alias debe tener de 6 a 20');
    });
  });
});
