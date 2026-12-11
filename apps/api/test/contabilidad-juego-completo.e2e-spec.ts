import { INestApplication } from '@nestjs/common';
import { textosPdf } from '../src/conciliacion/interprete';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, otroUsuario, sesionConPlan } from './helpers';

describe('juego completo de estados contables en PDF (entrega 74)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const texto = async (buf: Buffer) => (await textosPdf(buf)).map((p) => p.map((t) => t.t).join(' ')).join('\n');
  const SECCIONES = ['Estado de situación patrimonial', 'Estado de resultados', 'Estado de evolución del patrimonio neto', 'Estado de flujo de efectivo', 'Notas a los estados contables', 'Planilla anexa de bienes de uso', 'Anexo de gastos'];

  async function preparar() {
    const s = await sesionConPlan(app, prisma);
    const ej = await prisma.ejercicio.findFirstOrThrow({ where: { empresaId: s.empresaId, numero: 1 } });
    const bin = (url: string, http = s.http) => http.get(url).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on('data', (c: Buffer) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    return { s, ej, bin };
  }

  it('un solo PDF con las siete secciones, las notas con varios renglones y lo leen quienes ven el plan de cuentas', async () => {
    const { s, ej, bin } = await preparar();
    const r = await s.http.post('/api/contabilidad/asientos', {
      fecha: '2026-03-01', descripcion: 'Aporte', renglones: [{ cuentaContableId: await s.cuenta('1.1.01.002'), debe: 1000 }, { cuentaContableId: await s.cuenta('3.1.01'), haber: 1000 }],
    });
    expect(r.status).toBe(201);
    const largo = Array.from({ length: 120 }, (_, i) => `Renglón ${i + 1} de la nota de criterios de valuación.`).join('\n');
    await s.http.post('/api/contabilidad/notas', { ejercicioId: ej.id, titulo: 'Bases de presentación', texto: 'Los estados se presentan en pesos.' });
    await s.http.post('/api/contabilidad/notas', { ejercicioId: ej.id, titulo: 'Criterios de valuación', texto: largo });
    const pdf = await bin(`/api/contabilidad/estados/completo?ejercicioId=${ej.id}`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    const t = await texto(pdf.body as Buffer);
    for (const sec of SECCIONES) expect(t).toContain(sec);
    expect(t).toContain('Nota 1 - Bases de presentación');
    expect(t).toContain('Nota 2 - Criterios de valuación');
    expect(t).toContain('Renglón 120 de la nota');
    const lector = await otroUsuario(app, prisma, s.empresaId, ['plancuentas.ver']);
    expect((await bin(`/api/contabilidad/estados/completo?ejercicioId=${ej.id}`, lector.http)).status).toBe(200);
  });

  it('ejercicio sin movimientos ni notas: el PDF sale igual, y sin ejercicio toma el actual', async () => {
    const { bin } = await preparar();
    const pdf = await bin('/api/contabilidad/estados/completo');
    expect(pdf.status).toBe(200);
    const t = await texto(pdf.body as Buffer);
    for (const sec of SECCIONES) expect(t).toContain(sec);
    expect(t).toContain('Sin notas cargadas para el ejercicio');
  });
});
