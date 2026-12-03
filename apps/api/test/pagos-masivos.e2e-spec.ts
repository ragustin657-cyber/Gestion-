import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario } from './helpers';
import { FORMATO_EJEMPLO } from '../src/pagos/lotes/formato-pago';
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

  describe('formatos de pago', () => {
    it('guarda, lista y muestra la vista previa', async () => {
      const p = await prepararPagos(app, prisma);
      const ej = await p.http.get('/api/tesoreria/formatos-pago/ejemplo');
      expect(ej.status).toBe(200);
      expect(ej.body).toEqual(FORMATO_EJEMPLO);
      const r = await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, FORMATO_EJEMPLO);
      expect(r.status).toBe(200);
      const l = await p.http.get('/api/tesoreria/formatos-pago');
      expect(l.body).toHaveLength(1);
      expect(l.body[0]).toMatchObject({ cuentaBancariaId: p.ars.id, formato: { tipo: 'ANCHO_FIJO', extension: 'txt' } });
      expect(l.body[0].cuenta).toContain('Banco Nación');
      // Modificar: se reemplaza (upsert)
      await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, { ...FORMATO_EJEMPLO, extension: 'csv', tipo: 'SEPARADO', separador: ';' });
      expect((await p.http.get('/api/tesoreria/formatos-pago')).body[0].formato).toMatchObject({ tipo: 'SEPARADO', separador: ';', extension: 'csv' });
      const v = await p.http.post('/api/tesoreria/formatos-pago/vista-previa', FORMATO_EJEMPLO);
      expect(v.status).toBe(200);
      expect(v.body.texto.split('\r\n')).toHaveLength(5);
      expect(v.body.advertencias).toEqual([]);
    });

    it('errores: cuenta inexistente, formato inválido, desborde y permiso', async () => {
      const p = await prepararPagos(app, prisma);
      const nx = await p.http.put('/api/tesoreria/formatos-pago/00000000-0000-4000-8000-000000000000', FORMATO_EJEMPLO);
      expect(nx.status).toBe(404);
      expect(nx.body.message).toBe('Cuenta bancaria no encontrada');
      const sinLargo = await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, { ...FORMATO_EJEMPLO, detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE' }] });
      expect(sinLargo.status).toBe(400);
      const chico = { ...FORMATO_EJEMPLO, detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE', largo: 3 }] };
      const v = await p.http.post('/api/tesoreria/formatos-pago/vista-previa', chico);
      expect(v.status).toBe(400);
      expect(v.body.message).toContain('IMPORTE');
      const u = await otroUsuario(app, prisma, p.empresaId, ['tesoreria.ver']);
      expect((await u.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, FORMATO_EJEMPLO)).status).toBe(403);
    });
  });
});
