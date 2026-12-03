import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, facturaPendiente, limpiarBase, otroUsuario } from './helpers';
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

  describe('orden enviada al banco', () => {
    /** Pone la OP en un lote generado a mano (lo que hará la generación del lote). */
    const enviar = async (empresaId: string, cuentaBancariaId: string, opId: string, fechaPago = '2026-11-15') => {
      const lote = await prisma.lotePago.create({
        data: { empresaId, numero: 1, cuentaBancariaId, fechaPago: new Date(`${fechaPago}T00:00:00Z`), cantidad: 1, total: 0, nombreArchivo: 'x.txt', archivo: Buffer.from(''), creadoPor: 'x' },
      });
      await prisma.lotePagoOrden.create({ data: { empresaId, lotePagoId: lote.id, ordenPagoId: opId, importe: 0, cbu: CBU, cuit: '1', razonSocial: 'x' } });
      await prisma.ordenPago.update({ where: { id: opId }, data: { estado: 'ENVIADA_BANCO', fechaPago: new Date(`${fechaPago}T00:00:00Z`), version: { increment: 1 } } });
      return lote;
    };

    it('no se paga, modifica ni anula por fuera del lote; el detalle muestra el lote', async () => {
      const p = await prepararPagos(app, prisma);
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
      const lote = await enviar(p.empresaId, p.ars.id, op.id);
      const r = await p.pagar({ id: op.id, version: op.version + 1 }, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 1210, cuentaBancariaId: p.ars.id }]);
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('La orden está en el lote de pago 1');
      const a = await p.http.post(`/api/pagos/ordenes/${op.id}/anular`, { version: op.version + 1, motivo: 'x' });
      expect(a.status).toBe(400);
      expect(a.body.message).toBe('La orden está en el lote de pago 1');
      const d = await p.http.get(`/api/pagos/ordenes/${op.id}`);
      expect(d.body).toMatchObject({ estado: 'ENVIADA_BANCO', lote: { id: lote.id, numero: 1, estado: 'GENERADO' } });
      expect((await p.http.get('/api/pagos/pagos-a-realizar')).body.ordenesAprobadas).toEqual([expect.objectContaining({ id: op.id, estado: 'ENVIADA_BANCO' })]);
    });

    it('lo imputado en una enviada sigue comprometido', async () => {
      const p = await prepararPagos(app, prisma);
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
      await enviar(p.empresaId, p.ars.id, op.id);
      const otra = await p.http.post('/api/pagos/ordenes', { terceroId: p.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: f.movimientoId, importe: 1210 }] });
      expect(otra.status).toBe(400);
      expect(otra.body.message).toContain('supera el saldo disponible');
    });

    it('cuenta en el acumulado de Ganancias del mes como pagada', async () => {
      const p = await prepararPagos(app, prisma, { regimen: '94' });
      const f1 = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100000 });
      const f2 = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100000 });
      const op1 = await p.opAprobada([{ movimientoId: f1.movimientoId, importe: 121000 }]);
      const op2 = await p.opAprobada([{ movimientoId: f2.movimientoId, importe: 121000 }]);
      const ganancias = async () => {
        const r = await p.http.get(`/api/pagos/ordenes/${op2.id}/retenciones?fechaPago=2026-11-20`);
        return r.body.retenciones.find((x: { impuesto: string }) => x.impuesto === 'GANANCIAS').importe as string;
      };
      const sola = await ganancias();
      await enviar(p.empresaId, p.ars.id, op1.id);
      const conEnviada = await ganancias();
      await prisma.ordenPago.update({ where: { id: op1.id }, data: { estado: 'PAGADA' } });
      const conPagada = await ganancias();
      expect(conEnviada).toBe(conPagada);
      expect(conEnviada).not.toBe(sola);
    });
  });
});
