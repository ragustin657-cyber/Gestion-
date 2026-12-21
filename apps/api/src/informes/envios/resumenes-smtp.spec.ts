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
