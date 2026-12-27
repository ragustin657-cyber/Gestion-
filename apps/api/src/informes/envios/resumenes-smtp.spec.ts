import { SIN_CONEXION } from '../../correo/transporte';
import { EnviosProgramadosService } from './envios.service';

describe('resúmenes programados con el servidor de correo caído (E127)', () => {
  it('corta en la primera tanda que no pudo conectar, en vez de reintentar cada una', async () => {
    const masivo = jest.fn(async (ids: string[]) => ({ enviados: [], omitidos: ids.map((id) => ({ cliente: id, motivo: SIN_CONEXION })) }));
    const clientes = Array.from({ length: 120 }, (_, i) => ({ terceroId: `t${i}` }));
    const svc = new EnviosProgramadosService(
      {} as never, {} as never, {} as never, {} as never,
      { requerida: async () => ({}) } as never, {} as never,
      { agenda: async () => ({ clientes }) } as never, { masivo } as never,
    );
    await expect((svc as unknown as { resumenes: (e: unknown) => Promise<void> }).resumenes({ id: 'e', empresaId: 'x' })).rejects.toThrow(SIN_CONEXION);
    expect(masivo).toHaveBeenCalledTimes(1);
  });
});

describe('resúmenes: tandas mezcladas (revisión E127)', () => {
  const armar = (masivo: jest.Mock) => new EnviosProgramadosService(
    { db: { empresa: { findUniqueOrThrow: async () => ({ razonSocial: 'E' }) } } } as never, {} as never, {} as never, {} as never,
    { requerida: async () => ({}), enviar: async () => undefined } as never, {} as never,
    { agenda: async () => ({ clientes: Array.from({ length: 120 }, (_, i) => ({ terceroId: `t${i}` })) }) } as never, { masivo } as never,
  );
  const correr = (svc: EnviosProgramadosService) => (svc as unknown as { resumenes: (e: unknown) => Promise<void> }).resumenes({ id: 'e', empresaId: 'x', destinatarios: ['a@b.c'], nombre: 'R' });
  it('una tanda con un cliente sin email y el resto sin conexión también corta', async () => {
    const masivo = jest.fn(async (ids: string[]) => ({ enviados: [], omitidos: ids.map((id, i) => ({ cliente: id, motivo: i === 0 ? 'Sin email' : SIN_CONEXION })) }));
    await expect(correr(armar(masivo))).rejects.toThrow(SIN_CONEXION);
    expect(masivo).toHaveBeenCalledTimes(1);
  });
  it('una tanda que mandó algo y después perdió la conexión no corta', async () => {
    const masivo = jest.fn(async (ids: string[]) => ({ enviados: [{ cliente: ids[0] }], omitidos: ids.slice(1).map((id) => ({ cliente: id, motivo: SIN_CONEXION })) }));
    await correr(armar(masivo));
    expect(masivo).toHaveBeenCalledTimes(3);
  });
});

describe('resúmenes: aviso tras el corte por correo caído (E151)', () => {
  it('los clientes de las tandas no intentadas figuran en el aviso con su nombre', async () => {
    const clientes = Array.from({ length: 120 }, (_, i) => ({ terceroId: `t${i}`, cliente: `Cliente ${i}` }));
    let tanda = 0;
    const masivo = jest.fn(async (ids: string[]) => (tanda++ === 0
      ? { enviados: ids.map((id) => ({ cliente: id })), omitidos: [] }
      : { enviados: [], omitidos: ids.map((id) => ({ terceroId: id, cliente: '', motivo: SIN_CONEXION })) }));
    const enviar = jest.fn(async () => undefined);
    const svc = new EnviosProgramadosService(
      { db: { empresa: { findUniqueOrThrow: async () => ({ razonSocial: 'E' }) } } } as never, {} as never, {} as never, {} as never,
      { requerida: async () => ({}), enviar } as never, {} as never,
      { agenda: async () => ({ clientes }) } as never, { masivo } as never,
    );
    await (svc as unknown as { resumenes: (e: unknown) => Promise<void> }).resumenes({ id: 'e', empresaId: 'x', destinatarios: ['a@b.c'], nombre: 'R' });
    expect(masivo).toHaveBeenCalledTimes(2);
    const texto = (enviar.mock.calls[0] as unknown as [unknown, { texto: string }])[1].texto;
    expect(texto).toContain('Omitidos: 70');
    expect(texto).toContain(`- Cliente 60: ${SIN_CONEXION}`);
    expect(texto).toContain(`- Cliente 119: ${SIN_CONEXION}`);
  });
});

describe('programador y «enviar ahora» (revisión E151)', () => {
  it('«enviar ahora» mientras el programador toma el envío se rechaza y sale una sola vez', async () => {
    const e = { id: 'e1', activo: true, informe: 'RESUMENES_CUENTA', proximoEnvio: new Date('2027-01-01T00:00:00Z'), frecuencia: 'MENSUAL', dia: 1 };
    let soltar!: () => void;
    const gate = new Promise<void>((ok) => (soltar = ok));
    const prisma = { envioProgramado: { findMany: async () => [e], updateMany: async () => { await gate; return { count: 1 }; } } };
    const tenant = { db: { envioProgramado: { findUnique: async () => e } } };
    const svc = new EnviosProgramadosService(tenant as never, prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    const ejecutar = jest.fn(async () => null);
    (svc as unknown as { ejecutar: typeof ejecutar }).ejecutar = ejecutar;
    const corrida = svc.procesarPendientes('2027-01-01');
    await new Promise((ok) => setImmediate(ok));
    await expect(svc.enviarAhora('e1')).rejects.toThrow('El envío ya está en curso');
    soltar();
    expect(await corrida).toEqual({ enviados: 1 });
    expect(ejecutar).toHaveBeenCalledTimes(1);
    // Terminada la corrida, el envío queda libre
    await svc.enviarAhora('e1');
    await svc.esperar('e1');
    expect(ejecutar).toHaveBeenCalledTimes(2);
  });
});
