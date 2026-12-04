import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { crearApp, limpiarBase, sesionConPlan } from './helpers';

describe('artículos', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => limpiarBase(prisma));
  afterAll(async () => app.close());

  const art = { codigo: 'TOR-001', descripcion: 'Tornillo 8mm', unidad: 'UN', alicuotaIva: 21 };

  it('crea artículo con cuenta de compra imputable', async () => {
    const { http, cuenta } = await sesionConPlan(app, prisma);
    const r = await http.post('/api/articulos', { ...art, cuentaCompraId: await cuenta('5.2.01') });
    expect(r.status).toBe(201);
    expect(r.body.alicuotaIva).toBe('21');
  });

  it('alícuota inexistente → 400', async () => {
    const { http } = await sesionConPlan(app, prisma);
    const r = await http.post('/api/articulos', { ...art, alicuotaIva: 19 });
    expect(r.status).toBe(400);
    expect(r.body.campos.alicuotaIva).toBe('Alícuota de IVA inválida');
  });

  it('cuenta no imputable → 400', async () => {
    const { http, cuenta } = await sesionConPlan(app, prisma);
    const r = await http.post('/api/articulos', { ...art, cuentaCompraId: await cuenta('5.2') });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe('La cuenta contable debe ser imputable');
  });

  it('código duplicado → 409 y búsqueda', async () => {
    const { http } = await sesionConPlan(app, prisma);
    await http.post('/api/articulos', art);
    expect((await http.post('/api/articulos', art)).status).toBe(409);
    const l = await http.get('/api/articulos?q=tornillo');
    expect(l.body.total).toBe(1);
  });
  describe('E66', () => {
    const crearVarios = async (empresaId: string, n: number) => {
      await prisma.articulo.createMany({ data: Array.from({ length: n }, (_, i) => ({ empresaId, codigo: `A${String(i).padStart(3, '0')}`, descripcion: `Art ${i}`, alicuotaIva: 21, activo: i !== n - 1 })) });
      const todos = await prisma.articulo.findMany({ where: { empresaId } });
      return (codigo: string) => todos.find((a) => a.codigo === codigo)!.id;
    };

    it('E66: ids trae esos artículos sin paginar, aunque estén inactivos o pasen de 200', async () => {
      const { http, empresaId } = await sesionConPlan(app, prisma);
      const idDe = await crearVarios(empresaId, 205);
      const r = await http.get(`/api/articulos?ids=${idDe('A204')},${idDe('A000')}`);
      expect(r.status).toBe(200);
      expect(r.body.items.map((a: { codigo: string }) => a.codigo).sort()).toEqual(['A000', 'A204']);
      expect(r.body.items.find((a: { codigo: string }) => a.codigo === 'A204')).toMatchObject({ activo: false, controlLote: expect.any(String) });
      expect((await http.get('/api/articulos?q=A204&porPagina=20')).body.items[0].codigo).toBe('A204');
    });

    it('E66: ids inválido → 400 "Artículo inválido"; más de 200 → 400 "Hasta 200 artículos por pedido"', async () => {
      const { http } = await sesionConPlan(app, prisma);
      const r = await http.get('/api/articulos?ids=xx');
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('Artículo inválido');
      const muchos = Array.from({ length: 201 }, () => '00000000-0000-4000-8000-000000000000').join(',');
      const m = await http.get(`/api/articulos?ids=${muchos}`);
      expect(m.status).toBe(400);
      expect(m.body.message).toBe('Hasta 200 artículos por pedido');
    });

    it('E66: controlaStock=true filtra los que controlan stock', async () => {
      const { http } = await sesionConPlan(app, prisma);
      await http.post('/api/articulos', { ...art, codigo: 'STK', controlaStock: true });
      await http.post('/api/articulos', { ...art, codigo: 'SRV' });
      const r = await http.get('/api/articulos?controlaStock=true');
      expect(r.body.items.map((a: { codigo: string }) => a.codigo)).toEqual(['STK']);
    });

    it('E66: con q, la coincidencia exacta de código va primero', async () => {
      const { http } = await sesionConPlan(app, prisma);
      await http.post('/api/articulos', { ...art, codigo: 'TOR', descripcion: 'Tornillo' });
      await http.post('/api/articulos', { ...art, codigo: 'ATOR', descripcion: 'Tor rojo' });
      const r = await http.get('/api/articulos?q=tor');
      expect(r.body.items.map((a: { codigo: string }) => a.codigo)).toEqual(['TOR', 'ATOR']);
    });
  });
});
