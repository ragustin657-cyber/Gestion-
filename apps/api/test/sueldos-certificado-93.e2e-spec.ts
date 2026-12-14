import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase } from './helpers';
import { prepararSueldos } from './helpers-sueldos';

/** Texto de un PDF sin comprimir generado por pdfkit. */
const textoPdf = (b: Buffer) => [...b.toString('latin1').matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => Buffer.from(m[1], 'hex').toString('latin1')).join('');

describe('sueldos: certificado de trabajo del art. 80 (E93)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const pdf = (s: Awaited<ReturnType<typeof prepararSueldos>>, url: string) =>
    s.http.get(url).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });

  it('emite el certificado con el tiempo de servicios y los períodos cerrados del empleado', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-10', 1000000);
    const e = await s.empleado({ cbu: '2850590940090418135201' });
    await s.empleado({ cbu: '2850590940090418135201' });
    const oct = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 10, fechaPago: '2026-10-28' })).body as { id: string };
    expect((await s.http.post(`/api/sueldos/liquidaciones/${oct.id}/cerrar`)).status).toBe(201);
    // Una mensual en borrador no aparece
    await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 9, fechaPago: '2026-09-28' });
    const fin = await s.http.post('/api/sueldos/egresos', { empleadoId: e.id, causa: 'RENUNCIA', fechaEgreso: '2026-11-15', preavisoOtorgado: false, fechaPago: '2026-11-19' });
    expect(fin.status).toBe(201);
    const url = `/api/sueldos/liquidaciones/${fin.body.id}/certificado-trabajo.pdf`;
    const borrador = await s.http.get(url);
    expect(borrador.status).toBe(400);
    expect(borrador.body.message).toBe('Cierre la liquidación final antes de emitir el certificado de trabajo');
    expect((await s.http.post(`/api/sueldos/liquidaciones/${fin.body.id}/cerrar`)).status).toBe(201);

    const r = await pdf(s, url);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toBe(`attachment; filename="certificado-trabajo-legajo-${e.legajo}.pdf"`);
    const t = textoPdf(r.body as Buffer);
    expect(t).toContain('CERTIFICADO DE TRABAJO');
    expect(t).toContain('Art. 80 de la Ley de Contrato de Trabajo');
    expect(t).toContain('20-17254359-7');
    expect(t).toContain('Pérez, Juan 1');
    expect(t).toContain('Causa del egreso: Renuncia');
    expect(t).toContain('Tiempo de servicios: 5 años, 8 meses y 15 días');
    expect(t).toContain('Vendedor B');
    expect(t).toContain('Mensual 10/2026');
    expect(t).toContain('Final 11/2026');
    expect(t).not.toContain('09/2026');
    expect(t).not.toContain('Juan 2');
    // Totales: remunerativo de los dos recibos y aportes de seguridad social y obra social (sin sindicato)
    const recibos = await prisma.reciboSueldo.findMany({ where: { empleadoId: e.id }, include: { renglones: true, contribuciones: true } });
    const rem = recibos.reduce((x, y) => x + Number(y.totalRemunerativo), 0);
    const aportes = recibos.flatMap((y) => y.renglones).filter((y) => ['500', '510', '520'].includes(y.codigo)).reduce((x, y) => x + Number(y.importe), 0);
    const contrib = recibos.flatMap((y) => y.contribuciones).filter((y) => ['SEGURIDAD_SOCIAL', 'OBRA_SOCIAL'].includes(y.destino)).reduce((x, y) => x + Number(y.importe), 0);
    const ar = (n: number) => n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect(aportes).toBeGreaterThan(0);
    expect(contrib).toBeGreaterThan(0);
    expect(t).toContain(ar(rem));
    expect(t).toContain(ar(aportes));
    expect(t).toContain(ar(contrib));
  });

  it('solo desde una liquidación final', async () => {
    const s = await prepararSueldos(app, prisma);
    await s.escala('Vendedor B', '2026-10', 1000000);
    await s.empleado({ cbu: '2850590940090418135201' });
    const oct = (await s.http.post('/api/sueldos/liquidaciones', { tipo: 'MENSUAL', anio: 2026, mes: 10, fechaPago: '2026-10-28' })).body as { id: string };
    const r = await s.http.get(`/api/sueldos/liquidaciones/${oct.id}/certificado-trabajo.pdf`);
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('El certificado de trabajo se emite desde una liquidación final');
    expect((await s.http.get('/api/sueldos/liquidaciones/00000000-0000-4000-8000-000000000000/certificado-trabajo.pdf')).status).toBe(404);
  });
});
