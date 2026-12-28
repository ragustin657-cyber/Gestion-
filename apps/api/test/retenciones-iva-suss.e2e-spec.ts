import { INestApplication } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararPagos } from './helpers-pagos';

const D = (x: Prisma.Decimal.Value) => new Prisma.Decimal(x);
interface Ret { impuesto: string; importe: string; base: string; comprobanteCompraId?: string | null }
let numero = 5000;
/** Texto de un PDF sin comprimir (como en contabilidad-libros). */
function textoPdf(pdf: Buffer): string {
  const partes: string[] = [];
  for (const m of pdf.toString('latin1').matchAll(/\[([^\]]*)\]\s*TJ/g)) partes.push(Buffer.from([...m[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => x[1]).join(''), 'hex').toString('latin1'));
  return partes.join('');
}

describe('retenciones de IVA y SUSS', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  /** Empresa agente de IVA y SUSS; proveedor RI con IVA 50 % y SUSS 6 % (sin mínimos). */
  const escenario = async (o: { agente?: boolean } = {}) => {
    const s = await prepararPagos(app, prisma);
    await prisma.empresa.update({ where: { id: s.empresaId }, data: { agenteRetencionIva: o.agente ?? true, agenteRetencionSuss: o.agente ?? true } });
    const iva = await prisma.regimenIva.findFirstOrThrow({ where: { empresaId: s.empresaId, porcentaje: 50 } });
    const suss = await prisma.regimenSuss.findFirstOrThrow({ where: { empresaId: s.empresaId, descripcion: 'Limpieza de inmuebles' } });
    await prisma.tercero.update({ where: { id: s.proveedorId }, data: { regimenIvaId: iva.id, regimenSussId: suss.id } });
    const comprobante = async (d: { neto: number; tipo?: string; letra?: string | null; asociado?: string; moneda?: string; cotizacion?: number }) => {
      const letra = d.letra === undefined ? 'A' : d.letra;
      const conIva = letra === 'A' || letra === 'M';
      const total = conIva ? Math.round(d.neto * 121) / 100 : d.neto;
      const r = await s.http.post('/api/compras/comprobantes', {
        terceroId: s.proveedorId, tipo: d.tipo ?? 'FACTURA', letra, puntoVenta: 3, numero: ++numero,
        fechaEmision: '2026-11-02', fechaContable: '2026-11-02', monedaCodigo: d.moneda ?? 'ARS', cotizacion: d.cotizacion ?? null, totalDeclarado: total,
        comprobanteAsociadoId: d.asociado ?? null,
        renglones: [{ origen: 'DIRECTO', descripcion: 'Servicio', cantidad: 1, precioUnitario: d.neto, alicuotaIva: conIva ? 21 : 0 }],
      });
      if (r.status !== 201) throw new Error(JSON.stringify(r.body));
      const mov = await prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenId: r.body.id } });
      return { id: r.body.id as string, movimientoId: mov.id, total, saldo: mov.saldo };
    };
    const retenciones = async (imputaciones: { movimientoId: string; importe: number | string }[]) => {
      const op = await s.opAprobada(imputaciones);
      return { op, rets: (await prisma.ordenPagoRetencion.findMany({ where: { ordenPagoId: op.id } })) as unknown as Ret[] };
    };
    return { ...s, iva, suss, comprobante, retenciones };
  };

  it('retiene IVA y SUSS por factura', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const b = await x.comprobante({ neto: 50000 });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }, { movimientoId: b.movimientoId, importe: b.total }]);
    const de = (imp: string, c: string) => rets.find((r) => r.impuesto === imp && r.comprobanteCompraId === c)!;
    expect(D(de('IVA', a.id).importe).toFixed(2)).toBe('10500.00');
    expect(D(de('IVA', b.id).importe).toFixed(2)).toBe('5250.00');
    expect(D(de('SUSS', a.id).importe).toFixed(2)).toBe('6000.00');
    expect(D(de('SUSS', b.id).importe).toFixed(2)).toBe('3000.00');
  });

  it('sin agente no retiene', async () => {
    const x = await escenario({ agente: false });
    const a = await x.comprobante({ neto: 100000 });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    expect(rets.filter((r) => ['IVA', 'SUSS'].includes(r.impuesto))).toEqual([]);
  });

  it('monotributo no retiene SUSS ni IVA', async () => {
    const x = await escenario();
    await prisma.tercero.update({ where: { id: x.proveedorId }, data: { condicionIva: 'MONOTRIBUTO' } });
    const a = await x.comprobante({ neto: 100000, letra: 'C' });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    expect(rets.filter((r) => ['IVA', 'SUSS'].includes(r.impuesto))).toEqual([]);
  });

  it('exentoIva no retiene IVA', async () => {
    const x = await escenario();
    await prisma.tercero.update({ where: { id: x.proveedorId }, data: { exentoIva: true } });
    const a = await x.comprobante({ neto: 100000 });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    expect(rets.map((r) => r.impuesto).filter((i) => ['IVA', 'SUSS'].includes(i))).toEqual(['SUSS']);
  });

  it('exclusión vigente a la mitad; vencida retiene completo', async () => {
    const x = await escenario();
    await prisma.tercero.update({ where: { id: x.proveedorId }, data: { exclusionIvaPorcentaje: 50, exclusionIvaHasta: new Date('2026-11-30T00:00:00Z') } });
    const a = await x.comprobante({ neto: 100000 });
    expect(D((await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }])).rets.find((r) => r.impuesto === 'IVA')!.importe).toFixed(2)).toBe('5250.00');
    await prisma.tercero.update({ where: { id: x.proveedorId }, data: { exclusionIvaHasta: new Date('2026-11-01T00:00:00Z') } });
    const b = await x.comprobante({ neto: 100000 });
    expect(D((await x.retenciones([{ movimientoId: b.movimientoId, importe: b.total }])).rets.find((r) => r.impuesto === 'IVA')!.importe).toFixed(2)).toBe('10500.00');
  });

  it('factura y nota de crédito en la misma OP', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const nc = await x.comprobante({ neto: 60000, tipo: 'NOTA_CREDITO', asociado: a.id });
    const { op, rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }, { movimientoId: nc.movimientoId, importe: Number(nc.saldo) }]);
    // Se pagan 40.000 + IVA: la base de IVA es 8.400 (50 % = 4.200) y la de SUSS 40.000 (6 % = 2.400)
    expect(rets.filter((r) => r.impuesto === 'IVA').map((r) => D(r.importe).toFixed(2))).toEqual(['4200.00']);
    expect(rets.filter((r) => r.impuesto === 'SUSS').map((r) => D(r.importe).toFixed(2))).toEqual(['2400.00']);
    expect(D(op.netoPagar).gt(0)).toBe(true);
  });

  it('E160: nota de crédito sin factura asociada: reduce lo pagado de cada factura en proporción', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const b = await x.comprobante({ neto: 50000 });
    const nc = await x.comprobante({ neto: 30000, tipo: 'NOTA_CREDITO' });
    const { op, rets } = await x.retenciones([
      { movimientoId: a.movimientoId, importe: a.total }, { movimientoId: b.movimientoId, importe: b.total }, { movimientoId: nc.movimientoId, importe: Number(nc.saldo) },
    ]);
    // La NC (30.000 + IVA) se reparte 2:1: se pagan 80.000 + IVA de A y 40.000 + IVA de B
    const de = (imp: string, c: string) => D(rets.find((r) => r.impuesto === imp && r.comprobanteCompraId === c)!.importe).toFixed(2);
    expect([de('IVA', a.id), de('IVA', b.id), de('SUSS', a.id), de('SUSS', b.id)]).toEqual(['8400.00', '4200.00', '4800.00', '2400.00']);
    expect(rets.filter((r) => ['IVA', 'SUSS'].includes(r.impuesto) && r.comprobanteCompraId === nc.id)).toEqual([]);
    expect(D(op.netoPagar).toFixed(2)).toBe(D(a.total + b.total - 36300 - 8400 - 4200 - 4800 - 2400).minus(rets.filter((r) => !['IVA', 'SUSS'].includes(r.impuesto)).reduce((t, r) => t.plus(r.importe), D(0))).toFixed(2));
  });

  it('pago parcial en dos OP', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const r1 = (await x.retenciones([{ movimientoId: a.movimientoId, importe: 50000 }])).rets.find((r) => r.impuesto === 'IVA')!;
    const r2 = (await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total - 50000 }])).rets.find((r) => r.impuesto === 'IVA')!;
    expect(D(r1.importe).plus(r2.importe).minus(10500).abs().lte(0.01)).toBe(true);
  });

  it('factura en dólares', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100, moneda: 'USD', cotizacion: 1000 });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    // IVA USD 21 a la cotización de la OP (1000) → base 21.000, 50 % = 10.500
    expect(D(rets.find((r) => r.impuesto === 'IVA')!.importe).toFixed(2)).toBe('10500.00');
  });

  it('al pagar: constancia, asiento y consulta', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const b = await x.comprobante({ neto: 50000 });
    const { op } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }, { movimientoId: b.movimientoId, importe: b.total }]);
    const r = await x.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: Number(op.netoPagar), cuentaBancariaId: x.ars.id }]);
    expect(r.status).toBe(200);
    const rets = await prisma.ordenPagoRetencion.findMany({ where: { ordenPagoId: op.id, impuesto: { in: ['IVA', 'SUSS'] } }, orderBy: [{ impuesto: 'asc' }, { certificadoNumero: 'asc' }] });
    expect(rets.map((y) => [y.impuesto, y.certificadoNumero])).toEqual([['IVA', 1], ['IVA', 2], ['SUSS', 1], ['SUSS', 2]]);
    const as = await x.asiento(r.body.asientoId);
    expect(as['2.1.02.003']).toEqual(['0', '15750']);
    expect(as['2.1.02.005']).toEqual(['0', '9000']);
    const pdf = await x.http.get(`/api/pagos/ordenes/${op.id}/certificados/${rets[0].id}/pdf`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const texto = textoPdf(pdf.body as Buffer);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    expect(texto).toContain('CONSTANCIA DE RETENCIÓN DE IVA');
    expect(texto).toContain('El certificado oficial se emite en el SIRE de ARCA');
    const consulta = (await x.http.get('/api/pagos/retenciones?desde=2026-11-01&hasta=2026-11-30&impuesto=IVA')).body as { certificado: string }[];
    expect(consulta.map((y) => y.certificado)).toEqual(['RET-IVA 00000001', 'RET-IVA 00000002']);
  });

  it('anular la OP anula sus retenciones de IVA y SUSS', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const { op } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    const r = await x.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: Number(op.netoPagar), cuentaBancariaId: x.ars.id }]);
    expect((await x.http.post(`/api/pagos/ordenes/${op.id}/anular`, { version: r.body.version, motivo: 'Error' })).status).toBe(200);
    expect(await prisma.ordenPagoRetencion.count({ where: { ordenPagoId: op.id, impuesto: { in: ['IVA', 'SUSS'] }, anulada: false } })).toBe(0);
  });

  /** Paga una OP con una factura de 100.000 + IVA y genera el SIRE del tipo pedido. */
  const conSire = async (tipo: 'SIRE_IVA' | 'SIRE_SUSS', o: { codigos?: boolean } = {}) => {
    const x = await escenario();
    if (o.codigos !== false) {
      await prisma.regimenIva.update({ where: { id: x.iva.id }, data: { codigoSire: '499' } });
      await prisma.regimenSuss.update({ where: { id: x.suss.id }, data: { codigoSire: '755' } });
    }
    const a = await x.comprobante({ neto: 100000 });
    const { op } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    const pago = await x.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: Number(op.netoPagar), cuentaBancariaId: x.ars.id }]);
    const generar = () => x.http.post('/api/impuestos/presentaciones', { tipo, periodo: '202611' });
    const lineas = async () => {
      const g = await generar();
      if (g.status !== 201) return { g, ls: [] as string[] };
      const b = await request(app.getHttpServer()).get(`/api/impuestos/presentaciones/${g.body.id}/archivo`).set('Authorization', `Bearer ${x.token}`).buffer(true)
        .parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
      return { g, ls: (b.body as Buffer).toString('latin1').split('\r\n').filter(Boolean) };
    };
    const comp = await prisma.comprobanteCompra.findUniqueOrThrow({ where: { id: a.id } });
    return { ...x, a, comp, op, pago, generar, lineas };
  };
  const pos = (l: string, desde: number, hasta: number) => l.slice(desde - 1, hasta);

  it('SIRE F.2005 (IVA)', async () => {
    const x = await conSire('SIRE_IVA');
    const { g, ls } = await x.lineas();
    expect(g.body.nombreArchivo).toBe('SIRE-F2005_30712345671_202611.txt'.replace('30712345671', (await prisma.empresa.findUniqueOrThrow({ where: { id: x.empresaId } })).cuit.replace(/\D/g, '')));
    expect(ls).toHaveLength(1);
    const [l] = ls;
    expect(l).toHaveLength(305);
    expect([pos(l, 1, 4), pos(l, 5, 40).trimEnd(), pos(l, 41, 43), pos(l, 44, 46), pos(l, 47, 56), pos(l, 57, 58), pos(l, 59, 59)]).toEqual(['0100', '00000001', '216', '499', '15/11/2026', '  ', '0']);
    expect([pos(l, 90, 103), pos(l, 104, 117), pos(l, 118, 118), pos(l, 119, 124), pos(l, 135, 136), pos(l, 137, 146)]).toEqual(['00000010500.00', '00000021000.00', '0', '      ', '01', '02/11/2026']);
    expect(pos(l, 147, 162)).toBe(`00003-${String(x.comp.numero).padStart(8, '0')}  `);
    expect([pos(l, 201, 214), pos(l, 245, 255)]).toEqual(['00000121000.00', (await prisma.tercero.findUniqueOrThrow({ where: { id: x.proveedorId } })).cuit.replace(/\D/g, '')]);
    expect(D(g.body.total).toFixed(2)).toBe('10500.00');
  });

  it('SIRE F.2004 (SUSS)', async () => {
    const x = await conSire('SIRE_SUSS');
    const { ls } = await x.lineas();
    const [l] = ls;
    expect(l).toHaveLength(191);
    const cuitEmpresa = (await prisma.empresa.findUniqueOrThrow({ where: { id: x.empresaId } })).cuit.replace(/\D/g, '');
    expect([pos(l, 1, 4), pos(l, 5, 8), pos(l, 9, 18).trimEnd(), pos(l, 19, 29), pos(l, 30, 32), pos(l, 33, 35), pos(l, 47, 56), pos(l, 57, 58)]).toEqual(['2004', '0100', '00000001', cuitEmpresa, '353', '755', '15/11/2026', '01']);
    expect([pos(l, 85, 98), pos(l, 99, 112)]).toEqual(['00000121000.00', '00000006000.00']);
  });

  it('SIRE sin código de régimen', async () => {
    const x = await conSire('SIRE_IVA', { codigos: false });
    const r = await x.generar();
    expect([r.status, r.body.message]).toEqual([400, 'Cargue el código SIRE del régimen Compraventa de cosas muebles']);
  });

  it('SIRE: la OP anulada no va y no hay quincenas', async () => {
    const x = await conSire('SIRE_IVA');
    expect((await x.http.post(`/api/pagos/ordenes/${x.op.id}/anular`, { version: x.pago.body.version, motivo: 'Error' })).status).toBe(200);
    const { g } = await x.lineas();
    expect(g.body.registros).toBe(0);
    expect((await x.http.post('/api/impuestos/presentaciones', { tipo: 'SIRE_IVA', periodo: '202611', quincena: 1 })).status).toBe(400);
  });

  // --- Revisión final E35 ---

  /** OP de anticipo pagada: deja un movimiento de anticipo con saldo a aplicar. */
  const anticipoPagado = async (x: Awaited<ReturnType<typeof escenario>>, importe: number) => {
    const op = await x.opAprobada([], { anticipo: { monedaCodigo: 'ARS', importe } });
    expect((await x.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: Number(op.netoPagar), cuentaBancariaId: x.ars.id }])).status).toBe(200);
    return prisma.movimientoCuentaCorriente.findFirstOrThrow({ where: { origenTipo: 'ANTICIPO', origenId: op.id } });
  };

  it('anticipo aplicado: IVA y SUSS sobre lo que se paga ahora y sin bloquear el pago', async () => {
    const x = await escenario();
    await prisma.regimenIva.update({ where: { id: x.iva.id }, data: { porcentaje: 100 } });
    const ant = await anticipoPagado(x, 950000);
    const a = await x.comprobante({ neto: 1000000 });
    const { op, rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }, { movimientoId: ant.id, importe: Number(ant.saldo) }]);
    // Se pagan 260.000 de 1.210.000: base IVA 210.000 × 260/1210 = 45.123,97 (100 %); SUSS 6 % sobre 214.876,03
    expect(rets.filter((r) => r.impuesto === 'IVA').map((r) => D(r.importe).toFixed(2))).toEqual(['45123.97']);
    expect(rets.filter((r) => r.impuesto === 'SUSS').map((r) => D(r.importe).toFixed(2))).toEqual(['12892.56']);
    expect(D(op.netoPagar).gt(0)).toBe(true);
  });

  it('anticipo que cubre la base de Ganancias: igual retiene IVA y SUSS sobre lo pagado', async () => {
    const x = await escenario();
    const ant = await anticipoPagado(x, 1000000);
    const a = await x.comprobante({ neto: 1000000 });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }, { movimientoId: ant.id, importe: Number(ant.saldo) }]);
    expect(rets.filter((r) => r.impuesto === 'IVA')).toHaveLength(1);
  });

  it('E162: factura en dólares pagada a otra cotización: la base usa la de la OP y el mínimo, la de la factura', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100, moneda: 'USD', cotizacion: 1000 });
    const op = await x.opAprobada([{ movimientoId: a.movimientoId, importe: a.total }], { cotizacion: 1200 });
    const rets = (await prisma.ordenPagoRetencion.findMany({ where: { ordenPagoId: op.id } })) as unknown as Ret[];
    // IVA USD 21 × 1.200 = 25.200, 50 % = 12.600; SUSS 6 % de USD 100 × 1.200 = 7.200
    expect(D(rets.find((r) => r.impuesto === 'IVA')!.importe).toFixed(2)).toBe('12600.00');
    expect(D(rets.find((r) => r.impuesto === 'SUSS')!.importe).toFixed(2)).toBe('7200.00');
    // Mínimo de 130.000: la factura vale 121.000 a su cotización (aunque a la de la OP serían 145.200): no retiene IVA
    await prisma.regimenIva.update({ where: { id: x.iva.id }, data: { minimoComprobante: 130000 } });
    const b = await x.comprobante({ neto: 100, moneda: 'USD', cotizacion: 1000 });
    const op2 = await x.opAprobada([{ movimientoId: b.movimientoId, importe: b.total }], { cotizacion: 1200 });
    expect(await prisma.ordenPagoRetencion.count({ where: { ordenPagoId: op2.id, impuesto: 'IVA' } })).toBe(0);
  });

  it('factura en dólares: el SIRE informa el total en pesos de la factura', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100, moneda: 'USD', cotizacion: 1000 });
    const op = await x.opAprobada([{ movimientoId: a.movimientoId, importe: a.total }], { cotizacion: 1200 });
    const r = await prisma.ordenPagoRetencion.findFirstOrThrow({ where: { ordenPagoId: op.id, impuesto: 'IVA' } });
    expect((r.detalle as Record<string, string>).total).toBe('121000.00');
  });

  it('exclusión con publicación futura no reduce; exclusión sin publicación no se guarda', async () => {
    const x = await escenario();
    await prisma.tercero.update({ where: { id: x.proveedorId }, data: { exclusionIvaPorcentaje: 50, exclusionIvaPublicacion: new Date('2026-12-15T00:00:00Z') } });
    const a = await x.comprobante({ neto: 100000 });
    expect(D((await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }])).rets.find((r) => r.impuesto === 'IVA')!.importe).toFixed(2)).toBe('10500.00');
    const mal = await x.http.patch(`/api/terceros/${x.proveedorId}`, { exclusionIvaPorcentaje: 50, exclusionIvaPublicacion: null });
    expect([mal.status, mal.body.message]).toEqual([400, 'Indique la fecha de publicación de la exclusión de IVA']);
  });

  it('la consulta de retenciones muestra el régimen de IVA por su nombre', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000 });
    const { op } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    await x.pagar(op, [{ tipo: 'TRANSFERENCIA', monedaCodigo: 'ARS', importe: Number(op.netoPagar), cuentaBancariaId: x.ars.id }]);
    const c = (await x.http.get('/api/pagos/retenciones?desde=2026-11-01&hasta=2026-11-30&impuesto=IVA')).body as { regimen: string }[];
    expect(c.map((y) => y.regimen)).toEqual(['Compraventa de cosas muebles']);
  });

  it('ticket no retiene', async () => {
    const x = await escenario();
    const a = await x.comprobante({ neto: 100000, tipo: 'TICKET', letra: null });
    const { rets } = await x.retenciones([{ movimientoId: a.movimientoId, importe: a.total }]);
    expect(rets.filter((r) => ['IVA', 'SUSS'].includes(r.impuesto))).toEqual([]);
  });
});
