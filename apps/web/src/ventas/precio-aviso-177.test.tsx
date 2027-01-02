import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { render, screen } from '@testing-library/react';
import { precioSugerido } from './precios';

describe('aviso del precio sugerido (E177)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('varios renglones sin cotización muestran un solo aviso', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ statusCode: 400, message: 'No hay cotización de USD para el 01/09/2026' }), { status: 400 })));
    render(<MantineProvider><Notifications /></MantineProvider>);
    for (const a of ['a1', 'a2', 'a3']) expect(await precioSugerido({ terceroId: 'c', articuloId: a, monedaCodigo: 'ARS' })).toBeNull();
    expect(await screen.findAllByText('Sin precio sugerido: No hay cotización de USD para el 01/09/2026')).toHaveLength(1);
  });
});
