import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { DEMO, mensajeSeed, sembrarDemo } from '../src/seed/demo';
import { limpiarBase } from './helpers';

describe('seed demo existente (E153)', () => {
  let app: INestApplicationContext;
  let prisma: PrismaService;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await mod.init();
    prisma = app.get(PrismaService);
    await limpiarBase(prisma);
  });
  afterAll(async () => app.close());

  it('a una demo ya creada le agrega los permisos nuevos de sus roles, sin tocar otras empresas', async () => {
    expect(await sembrarDemo(prisma)).toBe('creada');
    const demo = await prisma.empresa.findFirstOrThrow({ where: { razonSocial: DEMO.empresa } });
    const fact = await prisma.rol.findUniqueOrThrow({ where: { empresaId_nombre: { empresaId: demo.id, nombre: 'Facturación' } } });
    // Simula una demo creada antes de que existiera el permiso, con un permiso propio agregado a mano
    await prisma.rol.update({ where: { id: fact.id }, data: { permisos: [...fact.permisos.filter((p) => p !== 'intereses.liquidar'), 'cobranzas.gestionar'] } });
    const otra = await prisma.empresa.create({ data: { razonSocial: 'Otra S.A.', cuit: '30712345674', condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    const ajeno = await prisma.rol.create({ data: { empresaId: otra.id, nombre: 'Facturación', permisos: ['venta.ver'] } });

    const informe = { rolesActualizados: 0 };
    expect(await sembrarDemo(prisma, informe)).toBe('existente');
    expect(informe.rolesActualizados).toBe(1); // E157: el seed informa qué actualizó
    const despues = await prisma.rol.findUniqueOrThrow({ where: { id: fact.id } });
    expect(despues.permisos).toContain('intereses.liquidar');
    expect(despues.permisos).toContain('cobranzas.gestionar');
    expect(new Set(despues.permisos).size).toBe(despues.permisos.length);
    expect((await prisma.rol.findUniqueOrThrow({ where: { id: ajeno.id } })).permisos).toEqual(['venta.ver']);
    // Idempotente: una segunda corrida no cambia nada
    const otraVez = { rolesActualizados: 0 };
    await sembrarDemo(prisma, otraVez);
    expect(otraVez.rolesActualizados).toBe(0);
    expect((await prisma.rol.findUniqueOrThrow({ where: { id: fact.id } })).permisos).toEqual(despues.permisos);
  });

  it('revisión E153: una empresa real llamada «Demo S.A.» con otro CUIT no recibe los permisos', async () => {
    await limpiarBase(prisma);
    const real = await prisma.empresa.create({ data: { razonSocial: DEMO.empresa, cuit: '30700123452', condicionIva: 'RESPONSABLE_INSCRIPTO' } });
    const rol = await prisma.rol.create({ data: { empresaId: real.id, nombre: 'Administrador', permisos: ['venta.ver'] } });
    await sembrarDemo(prisma);
    expect((await prisma.rol.findUniqueOrThrow({ where: { id: rol.id } })).permisos).toEqual(['venta.ver']);
  });

  it('E157: el mensaje del seed dice si actualizó permisos', () => {
    expect(mensajeSeed('existente', 0)).toBe('La empresa demo ya existía; no se modificó nada.');
    expect(mensajeSeed('existente', 2)).toBe('La empresa demo ya existía; se agregaron permisos nuevos a 2 roles.');
    expect(mensajeSeed('existente', 1)).toBe('La empresa demo ya existía; se agregaron permisos nuevos a 1 rol.');
    expect(mensajeSeed('creada', 0)).toContain('Empresa demo creada.');
  });
});
