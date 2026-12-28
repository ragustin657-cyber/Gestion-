import { afterEach, describe, expect, it, vi } from 'vitest';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { FormatoLiquidacionModal } from './ImportacionTarjetas';

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });

function montar(guardado: Record<string, unknown>) {
  let soltarModelos: () => void = () => {};
  const modelos = new Promise<Response>((r) => { soltarModelos = () => r(json({ PRISMA: { nombre: 'Prisma', tipoArchivo: 'CSV', columnaCupon: '9' } })); });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('modelos') ? modelos : json(guardado)));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MantineProvider><QueryClientProvider client={qc}><FormatoLiquidacionModal tarjetaId="t1" onCerrar={() => {}} /></QueryClientProvider></MantineProvider>);
  return () => act(async () => { soltarModelos(); await modelos; await new Promise((r) => setTimeout(r, 20)); });
}

describe('formato de liquidación de tarjetas: el modelo que llega tarde no pisa lo editado (E158)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('con formato guardado, lo editado se mantiene cuando llegan los modelos', async () => {
    const soltar = montar({ tipoArchivo: 'XLSX', columnaCupon: '3' });
    const cupon = await screen.findByDisplayValue('3');
    fireEvent.change(cupon, { target: { value: '5' } });
    await soltar();
    expect(screen.getByLabelText('N° de cupón *')).toHaveValue('5');
  });

  it('sin formato guardado, se parte del modelo de Prisma recién cuando llega', async () => {
    const soltar = montar({});
    await soltar();
    expect(await screen.findByLabelText('N° de cupón *')).toHaveValue('9');
    fireEvent.change(screen.getByLabelText('N° de cupón *'), { target: { value: '7' } });
    expect(screen.getByLabelText('N° de cupón *')).toHaveValue('7');
  });
});

describe('formato de liquidación de tarjetas: reabrir (E158)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('al cerrar sin guardar y volver a abrir la misma tarjeta, vuelve el formato guardado', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('modelos') ? json({}) : json({ tipoArchivo: 'XLSX', columnaCupon: '3' })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const vista = (id: string | null) => <MantineProvider><QueryClientProvider client={qc}><FormatoLiquidacionModal tarjetaId={id} onCerrar={() => {}} /></QueryClientProvider></MantineProvider>;
    const { rerender } = render(vista('t1'));
    fireEvent.change(await screen.findByDisplayValue('3'), { target: { value: '5' } });
    rerender(vista(null));
    rerender(vista('t1'));
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();
  });
});

describe('formato de liquidación de tarjetas: datos del caché (revisión E158)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('al reabrir, el formato que trae la consulta nueva reemplaza al del caché', async () => {
    let cupon = '3';
    vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('modelos') ? json({}) : json({ tipoArchivo: 'XLSX', columnaCupon: cupon })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const vista = (id: string | null) => <MantineProvider><QueryClientProvider client={qc}><FormatoLiquidacionModal tarjetaId={id} onCerrar={() => {}} /></QueryClientProvider></MantineProvider>;
    const { rerender } = render(vista('t1'));
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();
    rerender(vista(null));
    cupon = '6'; // p. ej. guardado desde otra pestaña
    rerender(vista('t1'));
    expect(await screen.findByDisplayValue('6')).toBeInTheDocument();
  });
});
