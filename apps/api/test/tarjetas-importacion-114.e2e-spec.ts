import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararTesoreria } from './helpers-tesoreria';

/** Entrega 114: importar liquidaciones de tarjeta y conciliar los cupones automáticamente. */
describe('tarjetas: importación de liquidaciones (114)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const FORMATO = {
    tipoArchivo: 'CSV', separador: ';', hoja: null, filaInicio: 2, formatoFecha: 'DD/MM/AAAA', separadorDecimal: ',',
    columnaFechaPago: '1', columnaReferencia: '2', columnaLote: '3', columnaCupon: '4', columnaBruto: '5', columnaArancel: '6', columnaIvaArancel: '7',
    columnaRetIva: '8', columnaRetIibb: '9', columnaNeto: '10', jurisdiccionIibb: '902',
  };
  const ARCHIVO = [
    'Fecha;Liquidacion;Lote;Cupon;Bruto;Arancel;IVA;RetIVA;RetIIBB;Neto',
    '06/11/2026;L-500;L1;1001;100.000,00;-1.800,00;-378,00;-1.000,00;-1.500,00;95.322,00',
    '06/11/2026;L-500;L2;1001;50.000,00;-900,00;-189,00;-500,00;-750,00;47.661,00',
    '07/11/2026;L-501;L1;9999;20.000,00;-360,00;-75,60;0;0;19.564,40',
  ].join('\n');

  const escenario = async () => {
    const t = await prepararTesoreria(app, prisma);
    const visa = (await t.http.post('/api/tesoreria/tarjetas', { nombre: 'Visa crédito', tipo: 'CREDITO', cuentaBancariaId: t.ars.id })).body as { id: string };
    const ing = await t.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-05', cajaId: t.cajaCen.id, origen: 'CLIENTE', terceroId: t.clienteId, concepto: 'Cobranza',
      cupones: [{ tarjetaId: visa.id, lote: 'L1', numero: '1001', importe: 100000 }, { tarjetaId: visa.id, lote: 'L2', numero: '1001', importe: 50000 }, { tarjetaId: visa.id, lote: 'L1', numero: '2001', importe: 20000 }],
    });
    if (ing.status !== 201) throw new Error(JSON.stringify(ing.body));
    const subir = (ruta: string, texto: string, extra: Record<string, string> = {}) => {
      let r = request(app.getHttpServer()).post(`/api/tesoreria/liquidaciones-tarjeta/${ruta}`).set('Authorization', `Bearer ${t.token}`).field('tarjetaId', visa.id);
      for (const [k, v] of Object.entries(extra)) r = r.field(k, v);
      return r.attach('archivo', Buffer.from(texto, 'utf8'), 'liquidacion.csv');
    };
    return { ...t, visa, subir };
  };

  it('formato: modelos, sin formato 400, guardar y leer', async () => {
    const x = await escenario();
    const modelos = (await x.http.get('/api/tesoreria/tarjetas/modelos-liquidacion')).body as Record<string, { nombre: string }>;
    expect(Object.keys(modelos)).toEqual(expect.arrayContaining(['PRISMA', 'FISERV', 'MERCADO_PAGO']));
    const sin = await x.subir('importar', ARCHIVO);
    expect([sin.status, sin.body.message]).toEqual([400, 'La tarjeta no tiene formato de liquidación configurado']);
    expect((await x.http.get(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`)).body).toEqual({}); // null: sin formato
    expect((await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, FORMATO)).status).toBe(200);
    expect((await x.http.get(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`)).body).toMatchObject({ columnaCupon: '4', jurisdiccionIibb: '902' });
    expect((await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, { ...FORMATO, columnaCupon: '0' })).status).toBe(400);
  });

  it('E174: los cupones se buscan por número sin ceros a la izquierda y solo de la tarjeta', async () => {
    const x = await escenario();
    const master = (await x.http.post('/api/tesoreria/tarjetas', { nombre: 'Master', tipo: 'CREDITO', cuentaBancariaId: x.ars.id })).body as { id: string };
    const ing = await x.http.post('/api/tesoreria/ingresos', {
      fecha: '2026-11-05', cajaId: x.cajaCen.id, origen: 'CLIENTE', terceroId: x.clienteId, concepto: 'Cobranza',
      cupones: [{ tarjetaId: master.id, lote: 'L1', numero: '777', importe: 5000 }, { tarjetaId: x.visa.id, lote: 'L1', numero: '000777', importe: 5000 }, { tarjetaId: x.visa.id, lote: 'L1', numero: '00', importe: 3000 }],
    });
    expect(ing.status).toBe(201);
    const propio = await prisma.cuponTarjeta.findFirstOrThrow({ where: { tarjetaId: x.visa.id, numero: '000777' } });
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, FORMATO);
    const cero = await prisma.cuponTarjeta.findFirstOrThrow({ where: { tarjetaId: x.visa.id, numero: '00' } });
    // E175: un número de solo ceros queda en «0» de los dos lados
    const p = await x.subir('importar', ['encabezado', '06/11/2026;L-777;L1;0777;5.000,00;0;0;0;0;5.000,00', '06/11/2026;L-777;L1;000;3.000,00;0;0;0;0;3.000,00'].join('\n'));
    expect(p.body.grupos[0].filas.map((f: { estado: string; cuponId: string }) => [f.estado, f.cuponId])).toEqual([['ENCONTRADO', propio.id], ['ENCONTRADO', cero.id]]);
  });

  it('vista previa, confirmación y reimportación', async () => {
    const x = await escenario();
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, FORMATO);
    const p = await x.subir('importar', ARCHIVO);
    expect(p.status).toBe(200);
    const grupos = p.body.grupos as { fecha: string; referencia: string; bruto: string; arancel: string; ivaArancel: string; neto: string; liquidable: boolean; motivo: string | null; filas: { fila: number; cupon: string; estado: string }[] }[];
    expect(grupos.map((g) => [g.fecha, g.referencia, g.bruto, g.arancel, g.ivaArancel, g.neto, g.liquidable, g.motivo])).toEqual([
      ['2026-11-06', 'L-500', '150000.00', '2700.00', '567.00', '142983.00', true, null],
      ['2026-11-07', 'L-501', '20000.00', '360.00', '75.60', '19564.40', false, 'Hay cupones sin conciliar'],
    ]);
    expect(grupos[0].filas.map((f) => [f.fila, f.cupon, f.estado])).toEqual([[2, '1001', 'ENCONTRADO'], [3, '1001', 'ENCONTRADO']]);
    expect(grupos[1].filas[0].estado).toBe('NO_ENCONTRADO');

    const c = await x.subir('importar/confirmar', ARCHIVO);
    expect(c.status).toBe(201);
    expect(c.body.creadas.map((l: { referencia: string }) => l.referencia)).toEqual(['L-500']);
    const liq = await prisma.liquidacionTarjeta.findFirstOrThrow({ where: { referencia: 'L-500' }, include: { impuestos: true } });
    expect([liq.bruto.toFixed(2), liq.neto.toFixed(2), liq.impuestos.map((i) => `${i.clase}.${i.tipo}.${i.jurisdiccion ?? ''}=${i.importe.toFixed(2)}`).sort()])
      .toEqual(['150000.00', '142983.00', ['RETENCION.IIBB.902=2250.00', 'RETENCION.IVA.=1500.00']]);
    expect(await prisma.cuponTarjeta.count({ where: { liquidacionId: liq.id } })).toBe(2);

    const otra = await x.subir('importar', ARCHIVO);
    expect(otra.body.grupos[0]).toMatchObject({ liquidable: false, motivo: 'Liquidación ya importada' });
    expect(otra.body.grupos[0].filas[0].estado).toBe('YA_LIQUIDADO');
  });

  it('importe distinto, repetido y retención de IIBB sin jurisdicción', async () => {
    const x = await escenario();
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, { ...FORMATO, jurisdiccionIibb: null });
    const p = await x.subir('importar', [
      'encabezado',
      '06/11/2026;A;L1;2001;19.000,00;0;0;0;0;19.000,00',
      '06/11/2026;B;L1;1001;100.000,00;0;0;0;-100,00;99.900,00',
      '06/11/2026;B;L1;1001;100.000,00;0;0;0;0;100.000,00',
    ].join('\n'));
    const g = p.body.grupos as { referencia: string; liquidable: boolean; motivo: string | null; filas: { estado: string }[] }[];
    expect(g[0]).toMatchObject({ referencia: 'A', liquidable: false });
    expect(g[0].filas[0].estado).toBe('IMPORTE_DISTINTO');
    expect(g[1].filas.map((f) => f.estado)).toEqual(['ENCONTRADO', 'REPETIDO']);
    expect(g[1].motivo).toBe('Hay cupones sin conciliar');
    const q = await x.subir('importar', ['encabezado', '06/11/2026;C;L1;1001;100.000,00;0;0;0;-100,00;99.900,00'].join('\n'));
    expect(q.body.grupos[0]).toMatchObject({ liquidable: false, motivo: 'Indique en el formato la jurisdicción de la retención de IIBB' });
  });
  it('revisión: una fila con error bloquea su liquidación', async () => {
    const x = await escenario();
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, FORMATO);
    const p = await x.subir('importar', [
      'encabezado',
      '06/11/2026;L-500;L1;1001;100.000,00;0;0;0;0;100.000,00',
      '06/11/2026;L-500;L2;1001;abc;0;0;0;0;50.000,00',
    ].join('\n'));
    expect(p.body.errores).toEqual([expect.objectContaining({ fila: 3, mensaje: 'Importe del cupón inválido' })]);
    expect(p.body.grupos[0]).toMatchObject({ liquidable: false, motivo: 'Hay filas con error' });
  });

  it('revisión: sin número de liquidación los grupos se eligen por fecha', async () => {
    const x = await escenario();
    await x.http.put(`/api/tesoreria/tarjetas/${x.visa.id}/formato-liquidacion`, { ...FORMATO, columnaReferencia: null });
    const archivo = ['encabezado', '06/11/2026;X;L1;1001;100.000,00;0;0;0;0;100.000,00', '07/11/2026;X;L2;1001;50.000,00;0;0;0;0;50.000,00'].join('\n');
    const p = await x.subir('importar', archivo);
    const claves = (p.body.grupos as { clave: string; liquidable: boolean }[]).map((g) => [g.clave, g.liquidable]);
    expect(claves).toEqual([['2026-11-06|', true], ['2026-11-07|', true]]);
    const c = await x.subir('importar/confirmar', archivo, { grupos: JSON.stringify(['2026-11-07|']) });
    expect([c.status, c.body.creadas.map((l: { fecha: string }) => l.fecha)]).toEqual([201, ['2026-11-07']]);
  });
});
