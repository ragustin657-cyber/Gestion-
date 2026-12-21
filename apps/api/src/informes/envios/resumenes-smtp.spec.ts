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
