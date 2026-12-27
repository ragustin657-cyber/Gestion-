import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { conToken, crearApp, facturaPendiente, limpiarBase, loginComo, otroUsuario } from './helpers';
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
      // E132: modificarla también nombra el lote (no «solo borrador»)
      const m = await p.http.patch(`/api/pagos/ordenes/${op.id}`, { terceroId: p.proveedorId, fecha: '2026-11-10', imputaciones: [{ movimientoId: f.movimientoId, importe: 1210 }], version: op.version + 1 });
      expect([m.status, m.body.message]).toEqual([400, 'La orden está en el lote de pago 1']);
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

  describe('lotes de pago', () => {
    const CBU2 = '0170099220000067797370';
    type Prep = Awaited<ReturnType<typeof prepararPagos>>;
    const armar = async (o: { regimen?: string } = {}) => {
      const p = await prepararPagos(app, prisma, o);
      await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, FORMATO_EJEMPLO);
      await prisma.tercero.update({ where: { id: p.proveedorId }, data: { cbu: CBU } });
      return p;
    };
    /** Otro proveedor (copia del primero) con CBU. */
    const otroProveedor = async (p: Prep, cbu: string | null = CBU2) => {
      const t = await prisma.tercero.findUniqueOrThrow({ where: { id: p.proveedorId } });
      const { id: _id, ...resto } = t;
      const n = await prisma.tercero.create({ data: { ...resto, codigo: t.codigo + 100, razonSocial: 'Otro proveedor SA', cuit: '20123456786', cbu } as never });
      return n.id;
    };
    const generar = (p: Prep, ordenes: { id: string; version: number }[], extra: Record<string, unknown> = {}) =>
      p.http.post('/api/pagos/lotes', { cuentaBancariaId: p.ars.id, fechaPago: '2026-11-20', ordenes: ordenes.map((o) => ({ id: o.id, version: o.version })), ...extra });
    const estado = async (id: string) => (await prisma.ordenPago.findUniqueOrThrow({ where: { id } })).estado;

    it('E150: un lote no se genera con fecha de pago anterior a la de una orden', async () => {
      const p = await armar();
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }], { fecha: '2026-11-25' });
      const r = await generar(p, [op]);
      expect([r.status, r.body.message]).toEqual([400, `La fecha de pago no puede ser anterior a la de la orden 0001-${String((await prisma.ordenPago.findUniqueOrThrow({ where: { id: op.id } })).numero).padStart(8, "0")} (25/11/2026)`]);
      expect(await estado(op.id)).toBe('APROBADA');
      expect((await generar(p, [op], { fechaPago: '2026-11-25' })).status).toBe(201);
    });

    it('generar y confirmar con una rechazada', async () => {
      const p = await armar();
      const otro = await otroProveedor(p);
      const f1 = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const f2 = await facturaPendiente(p.http, prisma, { proveedorId: otro, neto: 2000 });
      const op1 = await p.opAprobada([{ movimientoId: f1.movimientoId, importe: 1210 }]);
      const op2 = await p.opAprobada([{ movimientoId: f2.movimientoId, importe: 2420 }], { terceroId: otro });
      const c = await p.http.get(`/api/pagos/lotes/candidatas?cuentaBancariaId=${p.ars.id}&fechaPago=2026-11-20`);
      expect(c.status).toBe(200);
      expect(c.body).toHaveLength(2);
      expect(c.body[0]).toMatchObject({ id: op1.id, cbu: CBU, netoPagar: '1210', motivo: null });

      const g = await generar(p, [op2, op1]);
      expect(g.status).toBe(201);
      expect(g.body.advertencias).toEqual([]);
      const lote = g.body.lote;
      expect(lote).toMatchObject({ numero: 1, estado: 'GENERADO', cantidad: 2, total: '3630', nombreArchivo: 'pagos-1-20261120.txt' });
      expect(await estado(op1.id)).toBe('ENVIADA_BANCO');
      const arch = await p.http.get(`/api/pagos/lotes/${lote.id}/archivo`).buffer(true).parse((res, cb) => {
        const partes: Buffer[] = [];
        res.on('data', (x: Buffer) => partes.push(x));
        res.on('end', () => cb(null, Buffer.concat(partes)));
      });
      expect(arch.headers['content-disposition']).toContain('pagos-1-20261120.txt');
      const lineas = (arch.body as Buffer).toString('latin1').split('\r\n');
      expect(lineas).toHaveLength(5);
      // Por número de orden: op1 primero
      expect(lineas[1]).toContain(CBU);
      expect(lineas[1]).toContain('000000000121000');
      expect(lineas[2]).toContain(CBU2);
      expect(Buffer.compare(arch.body as Buffer, Buffer.from((await prisma.lotePago.findUniqueOrThrow({ where: { id: lote.id } })).archivo))).toBe(0);

      const sinMotivo = await p.http.post(`/api/pagos/lotes/${lote.id}/confirmar`, { version: lote.version, rechazadas: [{ ordenPagoId: op2.id, motivo: '' }] });
      expect(sinMotivo.status).toBe(400);
      const r = await p.http.post(`/api/pagos/lotes/${lote.id}/confirmar`, { version: lote.version, rechazadas: [{ ordenPagoId: op2.id, motivo: 'CBU inexistente' }] });
      expect(r.status).toBe(200);
      expect(r.body.estado).toBe('CONFIRMADO');
      const o1 = (await p.http.get(`/api/pagos/ordenes/${op1.id}`)).body;
      expect(o1).toMatchObject({ estado: 'PAGADA', fechaPago: '2026-11-20T00:00:00.000Z', lote: { numero: 1, estado: 'CONFIRMADO' } });
      expect(o1.medios).toEqual([expect.objectContaining({ tipo: 'TRANSFERENCIA', importe: '1210', cuentaBancariaId: p.ars.id, referencia: 'Lote de pago 1' })]);
      expect(o1.asientoId).toBeTruthy();
      expect(await prisma.movimientoTesoreria.count({ where: { origenTipo: 'OP', origenId: op1.id } })).toBe(1);
      const o2 = (await p.http.get(`/api/pagos/ordenes/${op2.id}`)).body;
      expect(o2).toMatchObject({ estado: 'APROBADA', fechaPago: null, lote: null, netoPagar: '2420' });
      const d = (await p.http.get(`/api/pagos/lotes/${lote.id}`)).body;
      expect(d.renglones.map((x: { numeroOp: number; resultado: string; motivoRechazo: string | null }) => [x.numeroOp, x.resultado, x.motivoRechazo]))
        .toEqual([[o1.numero, 'PAGADA', null], [o2.numero, 'RECHAZADA', 'CBU inexistente']]);
      const lista = (await p.http.get('/api/pagos/lotes')).body;
      expect(lista).toEqual([expect.objectContaining({ id: lote.id, numero: 1, estado: 'CONFIRMADO', cantidad: 2, total: '3630' })]);
    });

    it('mismo proveedor dos órdenes: Ganancias acumulada y confirmación con lo guardado', async () => {
      const p = await armar({ regimen: '94' });
      const f1 = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100000 });
      const f2 = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 100000 });
      const op1 = await p.opAprobada([{ movimientoId: f1.movimientoId, importe: 121000 }]);
      const op2 = await p.opAprobada([{ movimientoId: f2.movimientoId, importe: 121000 }]);
      const g = await generar(p, [op1, op2]);
      expect(g.status).toBe(201);
      const gan = async (id: string) => (await prisma.ordenPagoRetencion.findFirstOrThrow({ where: { ordenPagoId: id, impuesto: 'GANANCIAS' } })).importe.toNumber();
      const enLote = (await gan(op1.id)) + (await gan(op2.id));
      // Referencia: una sola orden por las dos facturas, en otra empresa
      const q = await prepararPagos(app, prisma, { regimen: '94' });
      const q1 = await facturaPendiente(q.http, prisma, { proveedorId: q.proveedorId, neto: 100000 });
      const q2 = await facturaPendiente(q.http, prisma, { proveedorId: q.proveedorId, neto: 100000 });
      const una = await q.opAprobada([{ movimientoId: q1.movimientoId, importe: 121000 }, { movimientoId: q2.movimientoId, importe: 121000 }]);
      const ref = (await q.http.get(`/api/pagos/ordenes/${una.id}/retenciones?fechaPago=2026-11-20`)).body.retenciones.find((x: { impuesto: string }) => x.impuesto === 'GANANCIAS');
      expect(enLote).toBeCloseTo(Number(ref.importe), 2);
      const antes = (await prisma.ordenPago.findUniqueOrThrow({ where: { id: op2.id } })).netoPagar.toString();
      const r = await p.http.post(`/api/pagos/lotes/${g.body.lote.id}/confirmar`, { version: g.body.lote.version, rechazadas: [] });
      expect(r.status).toBe(200);
      const o2 = await prisma.ordenPago.findUniqueOrThrow({ where: { id: op2.id }, include: { medios: true } });
      expect(o2.estado).toBe('PAGADA');
      expect(o2.netoPagar.toString()).toBe(antes);
      expect(o2.medios[0].importe.toString()).toBe(antes);
      expect(await gan(op2.id)).toBeCloseTo(enLote - (await gan(op1.id)), 2);
    });

    it('orden modificada al generar: nada a medias', async () => {
      const p = await armar();
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
      const vieja = await generar(p, [{ id: op.id, version: op.version - 1 }]);
      expect(vieja.status).toBe(409);
      expect(await prisma.lotePago.count()).toBe(0);
      await p.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: 1210, cuentaBancariaId: p.ars.id }]);
      const pagada = await generar(p, [{ id: op.id, version: op.version + 1 }]);
      expect(pagada.status).toBe(400);
      expect(pagada.body.message).toMatch(/^La orden 0001-\d{8} no está aprobada$/);
      expect(await prisma.lotePago.count()).toBe(0);
    });

    it('formato con desborde: 400 con el campo y el registro, nada guardado', async () => {
      const p = await armar();
      await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, { ...FORMATO_EJEMPLO, detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE', largo: 3 }] });
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
      const g = await generar(p, [op]);
      expect(g.status).toBe(400);
      expect(g.body.message).toContain('IMPORTE');
      expect(g.body.message).toContain('registro 1');
      expect(await estado(op.id)).toBe('APROBADA');
      expect(await prisma.lotePago.count()).toBe(0);
    });

    it('proveedor sin CBU y cuenta en dólares', async () => {
      const p = await armar();
      const sinCbu = await otroProveedor(p, null);
      const f = await facturaPendiente(p.http, prisma, { proveedorId: sinCbu, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }], { terceroId: sinCbu });
      const c = await p.http.get(`/api/pagos/lotes/candidatas?cuentaBancariaId=${p.ars.id}&fechaPago=2026-11-20`);
      expect(c.body[0]).toMatchObject({ id: op.id, cbu: null, motivo: 'El proveedor no tiene CBU' });
      const g = await generar(p, [op]);
      expect(g.status).toBe(400);
      expect(g.body.message).toBe('El proveedor Otro proveedor SA no tiene CBU');
      const usd = (await p.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: p.ars.bancoId, numero: '2', monedaCodigo: 'USD', cuentaContableId: p.ars.cuentaContableId })).body;
      await p.http.put(`/api/tesoreria/formatos-pago/${usd.id}`, FORMATO_EJEMPLO);
      const u = await generar(p, [op], { cuentaBancariaId: usd.id });
      expect(u.status).toBe(400);
      expect(u.body.message).toBe('El lote solo admite cuentas en pesos');
      const sinFormato = (await p.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: p.ars.bancoId, numero: '3', monedaCodigo: 'ARS', cuentaContableId: p.ars.cuentaContableId })).body;
      const sf = await generar(p, [op], { cuentaBancariaId: sinFormato.id });
      expect(sf.body.message).toBe('La cuenta no tiene formato de archivo de pago');
    });

    it('anular el lote, confirmar dos veces y permiso', async () => {
      const p = await armar();
      const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
      const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
      const g = await generar(p, [op]);
      const lote = g.body.lote;
      const sinPermiso = await otroUsuario(app, prisma, p.empresaId, ['op.ver']);
      expect((await sinPermiso.http.post(`/api/pagos/lotes/${lote.id}/anular`, { version: lote.version, motivo: 'x' })).status).toBe(403);
      const a = await p.http.post(`/api/pagos/lotes/${lote.id}/anular`, { version: lote.version, motivo: 'No se subió' });
      expect(a.status).toBe(200);
      expect(a.body).toMatchObject({ estado: 'ANULADO', motivoAnulacion: 'No se subió' });
      expect(await prisma.ordenPago.findUniqueOrThrow({ where: { id: op.id } })).toMatchObject({ estado: 'APROBADA', fechaPago: null });
      const c = await p.http.post(`/api/pagos/lotes/${lote.id}/confirmar`, { version: a.body.version, rechazadas: [] });
      expect(c.status).toBe(400);
      expect(c.body.message).toBe('El lote no está generado');
      // La orden vuelve a poder ir en otro lote, que se confirma una sola vez
      const v = (await prisma.ordenPago.findUniqueOrThrow({ where: { id: op.id } })).version;
      const g2 = await generar(p, [{ id: op.id, version: v }]);
      expect(g2.body.lote.numero).toBe(2);
      expect((await p.http.post(`/api/pagos/lotes/${g2.body.lote.id}/confirmar`, { version: g2.body.lote.version, rechazadas: [] })).status).toBe(200);
      expect((await p.http.post(`/api/pagos/lotes/${g2.body.lote.id}/confirmar`, { version: g2.body.lote.version, rechazadas: [] })).status).toBe(409);
      expect((await sinPermiso.http.post('/api/pagos/lotes', { cuentaBancariaId: p.ars.id, fechaPago: '2026-11-20', ordenes: [{ id: op.id, version: 0 }] })).status).toBe(403);
    });
    describe('revisión E65', () => {
      it('un usuario de sucursal no ve, baja, confirma ni anula lotes', async () => {
        const p = await armar();
        const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
        const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
        const lote = (await generar(p, [op])).body.lote;
        const suc = (await p.http.get('/api/tesoreria/sucursales')).body[0];
        const u = await otroUsuario(app, prisma, p.empresaId, ['op.ver', 'pago.ejecutar']);
        await prisma.usuarioEmpresa.update({ where: { usuarioId_empresaId: { usuarioId: u.usuario.id, empresaId: p.empresaId } }, data: { sucursalId: suc.id } });
        const h = conToken(app, await loginComo(app, u.usuario.email, 'clave-segura-123', p.empresaId));
        expect((await h.get('/api/pagos/lotes')).body).toEqual([]);
        for (const r of [
          await h.get(`/api/pagos/lotes/${lote.id}`),
          await h.get(`/api/pagos/lotes/${lote.id}/archivo`),
          await h.post(`/api/pagos/lotes/${lote.id}/confirmar`, { version: lote.version, rechazadas: [] }),
          await h.post(`/api/pagos/lotes/${lote.id}/anular`, { version: lote.version, motivo: 'x' }),
        ]) expect([r.status, r.body.message]).toEqual([404, 'Lote de pago no encontrado']);
        expect((await prisma.lotePago.findUniqueOrThrow({ where: { id: lote.id } })).estado).toBe('GENERADO');
      });

      it('si una orden falla al confirmar, el error dice cuál', async () => {
        const p = await armar();
        const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
        const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
        const lote = (await generar(p, [op])).body.lote;
        // El saldo del comprobante cambia entre la generación y la confirmación
        await prisma.movimientoCuentaCorriente.update({ where: { id: f.movimientoId }, data: { saldo: 100, saldoPesos: 100 } });
        const r = await p.http.post(`/api/pagos/lotes/${lote.id}/confirmar`, { version: lote.version, rechazadas: [] });
        expect(r.status).toBe(400);
        const num = (await prisma.ordenPago.findUniqueOrThrow({ where: { id: op.id } })).numero!;
        expect(r.body.message).toBe(`OP 0001-${String(num).padStart(8, '0')}: El saldo de un comprobante cambió: revise la orden de pago`);
      });

      it('no se genera un lote con fecha conciliada', async () => {
        const p = await armar();
        const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
        const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
        await prisma.conciliacion.create({
          data: { empresaId: p.empresaId, cuentaBancariaId: p.ars.id, desde: new Date('2026-11-01T00:00:00Z'), hasta: new Date('2026-11-25T00:00:00Z'), estado: 'CERRADA', saldoInicial: 0, saldoFinal: 0, creadoPor: '00000000-0000-4000-8000-000000000000' } as never,
        });
        const g = await generar(p, [op]);
        expect([g.status, g.body.message]).toEqual([400, 'La cuenta está conciliada hasta 25/11/2026']);
        expect(await estado(op.id)).toBe('APROBADA');
      });

      it('el error de formato nombra la orden', async () => {
        const p = await armar();
        await p.http.put(`/api/tesoreria/formatos-pago/${p.ars.id}`, { ...FORMATO_EJEMPLO, detalle: [{ dato: 'IMPORTE', tipo: 'IMPORTE', largo: 3 }] });
        const f = await facturaPendiente(p.http, prisma, { proveedorId: p.proveedorId, neto: 1000 });
        const op = await p.opAprobada([{ movimientoId: f.movimientoId, importe: 1210 }]);
        const g = await generar(p, [op]);
        const num = (await prisma.ordenPago.findUniqueOrThrow({ where: { id: op.id } })).numero!;
        expect(g.body.message).toContain(`(OP 0001-${String(num).padStart(8, '0')})`);
      });
    });
  });
});
