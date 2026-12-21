import { CAMPO_COMISION, CAMPO_COMISION_RUBRO } from './articulos/RubrosArticulosPage';
import { textoDetalle } from './pagos/TablaRetenciones';

describe('pulido (127)', () => {
  it('la exclusión no repite el signo de porcentaje', () => {
    expect(textoDetalle({ exclusion: '50' })).toBe('Exclusión: 50 %');
  });
  it('la ayuda de la comisión del rubro no menciona «el del rubro»; la del artículo sí', () => {
    expect(CAMPO_COMISION_RUBRO.ayuda).not.toMatch(/del rubro/);
    expect(CAMPO_COMISION_RUBRO.ayuda).toMatch(/vendedor/);
    expect(CAMPO_COMISION.ayuda).toMatch(/del rubro/);
  });
});

describe('pulido (127): formato de liquidación de tarjetas', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('si no se pudo leer el formato guardado muestra el error y no deja guardar (no pisa el formato con el modelo)', async () => {
    const { MantineProvider } = await import('@mantine/core');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { render, screen } = await import('@testing-library/react');
    const { FormatoLiquidacionModal } = await import('./tesoreria/ImportacionTarjetas');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('modelos')
      ? new Response(JSON.stringify({ PRISMA: { nombre: 'Prisma', tipoArchivo: 'CSV' } }), { status: 200, headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ message: 'Falla interna' }), { status: 500, headers: { 'content-type': 'application/json' } })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MantineProvider><QueryClientProvider client={qc}><FormatoLiquidacionModal tarjetaId="t1" onCerrar={() => {}} /></QueryClientProvider></MantineProvider>);
    expect(await screen.findByText('Falla interna')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar formato' })).toBeDisabled();
  });
});
