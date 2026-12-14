import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

type Vep = { periodo: string; cuit: string; lineas: { impuesto: string; descripcion: string; concepto: string; subconcepto: string; importe: string }[]; total: string; pagado: string; pendiente: string };

describe('sueldos: datos del VEP del F.931 (E87)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const escenario = async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-11', 1000000);
    const e = await s.empleado();
    const banco = (await s.http.post('/api/tesoreria/bancos', { nombre: 'Banco Nación' })).body;
    const cuentaBanco = await s.cuenta('1.1.01.002');
    const ars = (await s.http.post('/api/tesoreria/cuentas-bancarias', { bancoId: banco.id, numero: '1', monedaCodigo: 'ARS', cuentaContableId: cuentaBanco })).body as { id: string };
    const l = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 11, fechaPago: '2026-11-30' })).body as { id: string };
    await s.http.put(`/api/sueldos/liquidaciones/${l.id}/novedades`, { empleadoId: e.id, novedades: [{ tipo: 'HORAS_EXTRA_50', cantidad: 4 }] });
    return { ...s, ars, l };
  };

  it('importes por código de impuesto, pagado y pendiente', async () => {
    const x = await escenario();
    await x.http.post(`/api/sueldos/liquidaciones/${x.l.id}/cerrar`);
    const ver = async () => (await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=11')).body as Vep;
    const v = await ver();
    const empresa = await prisma.empresa.findUniqueOrThrow({ where: { id: x.empresaId } });
    expect(v.periodo).toBe('2026-11');
    expect(v.cuit).toBe(empresa.cuit.replace(/\D/g, ''));
    expect(v.lineas).toEqual([
      { impuesto: '301', descripcion: 'Aportes de seguridad social', concepto: '019', subconcepto: '019', importe: '163655.10' },
      { impuesto: '351', descripcion: 'Contribuciones de seguridad social', concepto: '019', subconcepto: '019', importe: '209153.03' },
      { impuesto: '302', descripcion: 'Aportes de obra social', concepto: '019', subconcepto: '019', importe: '35068.95' },
      { impuesto: '352', descripcion: 'Contribuciones de obra social', concepto: '019', subconcepto: '019', importe: '70137.90' },
      { impuesto: '312', descripcion: 'Ley de riesgos del trabajo', concepto: '019', subconcepto: '019', importe: '30724.13' },
      { impuesto: '028', descripcion: 'Seguro colectivo de vida obligatorio', concepto: '019', subconcepto: '019', importe: '1000.00' },
    ]);
    expect(v).toMatchObject({ total: '509739.11', pagado: '0.00', pendiente: '509739.11' });

    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; cuentaContableId: string }[]).find((f) => f.codigo === '2.1.03.002')!;
    const p = await x.http.post('/api/sueldos/cargas-sociales/pagos', { anio: 2026, mes: 11, cuentaContableDeudaId: cs.cuentaContableId, importe: 9739.11, fecha: '2026-11-30', cuentaBancariaId: x.ars.id });
    expect(p.status).toBe(201);
    expect(await ver()).toMatchObject({ pagado: '9739.11', pendiente: '500000.00' });
    await x.http.post(`/api/sueldos/cargas-sociales/pagos/${p.body.id}/anular`);
    expect(await ver()).toMatchObject({ pagado: '0.00', pendiente: '509739.11' });

    const xlsx = await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=11&formato=xlsx');
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    const pdf = await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=11&formato=pdf');
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it('otros descuentos de la cuenta no entran en el VEP ni dejan el pendiente negativo; códigos en cero se omiten', async () => {
    const x = await escenario();
    await prisma.contribucionPatronal.updateMany({ where: { empresaId: x.empresaId, destino: 'SEGURO_VIDA' }, data: { activa: false } });
    await x.http.post('/api/sueldos/conceptos', { codigo: '810', nombre: 'Cuota préstamo', clase: 'DESCUENTO', tipo: 'FIJO', parametros: { importe: 10000 }, orden: 810 });
    await x.http.post(`/api/sueldos/liquidaciones/${x.l.id}/cerrar`);
    const ver = async () => (await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=11')).body as Vep;
    const v = await ver();
    expect(v.lineas.map((l) => l.impuesto)).toEqual(['301', '351', '302', '352', '312']);
    const cs = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=11')).body as { codigo: string; cuentaContableId: string; pendiente: string }[]).find((f) => f.codigo === '2.1.03.002')!;
    expect(cs.pendiente).toBe(v.lineas.reduce((a, l) => a + Number(l.importe), 10000).toFixed(2));
    const p = await x.http.post('/api/sueldos/cargas-sociales/pagos', { anio: 2026, mes: 11, cuentaContableDeudaId: cs.cuentaContableId, importe: 10000, fecha: '2026-11-30', cuentaBancariaId: x.ars.id });
    expect(p.status).toBe(201);
    expect(await ver()).toMatchObject({ pagado: '0.00', pendiente: v.total });
    await x.http.post('/api/sueldos/cargas-sociales/pagos', { anio: 2026, mes: 11, cuentaContableDeudaId: cs.cuentaContableId, importe: Number(v.total), fecha: '2026-11-30', cuentaBancariaId: x.ars.id });
    expect(await ver()).toMatchObject({ pagado: v.total, pendiente: '0.00' });
  });

  it('suma la mensual y el SAC del mes', async () => {
    const x = await escenario();
    await x.http.post(`/api/sueldos/liquidaciones/${x.l.id}/cerrar`);
    const m = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 12, fechaPago: '2026-12-30' })).body as { id: string };
    expect((await x.http.post(`/api/sueldos/liquidaciones/${m.id}/cerrar`)).status).toBe(201);
    const solo = (await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=12')).body as Vep;
    const sac = (await x.http.post('/api/sueldos/liquidaciones', { tipo: 'SAC', anio: 2026, mes: 12, fechaPago: '2026-12-18' })).body as { id: string };
    expect((await x.http.post(`/api/sueldos/liquidaciones/${sac.id}/cerrar`)).status).toBe(201);
    const v = (await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=12')).body as Vep;
    const det = ((await x.http.get('/api/sueldos/cargas-sociales?anio=2026&mes=12')).body as { codigo: string; detalle?: Record<string, string> }[]).find((f) => f.codigo === '2.1.03.002')!.detalle!;
    expect(v.lineas.find((l) => l.impuesto === '301')!.importe).toBe(det.aportesSS);
    expect(v.total).toBe(Object.values(det).reduce((a, y) => a + Number(y), 0).toFixed(2));
    expect(Number(v.total)).toBeGreaterThan(Number(solo.total));
  });

  it('errores', async () => {
    const x = await escenario();
    expect((await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=11')).body.message).toBe('No hay liquidaciones cerradas de 11/2026');
    expect((await x.http.get('/api/sueldos/vep-f931?anio=2026&mes=13')).body.message).toBe('Mes inválido');
  });
});
