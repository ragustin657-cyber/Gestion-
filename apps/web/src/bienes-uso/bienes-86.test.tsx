import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { BienesPage, FichaBienPage, FormEdicionBien } from './BienesPage';

const BIEN = {
  id: 'b1', numero: 7, descripcion: 'Camión', rubro: { id: 'r', nombre: 'Rodados' }, fechaAlta: '2026-03-15', valorOrigen: '1200000.00', vidaUtilMeses: 60, valorResidual: '0.00', origen: 'FACTURA', estado: 'ACTIVO',
  fechaBaja: null, motivoBaja: null, vidaUtilImpositivaAnios: null, valorTerreno: '0.00', amortizaciones: [], amortizacionContabilizada: '0.00', residualContable: '1000.00', asientoAltaId: null, asientoBajaId: null,
  amortizacionInicial: '0.00', fechaAmortizacionInicial: null, centroCostoId: 'c1', bienPadreId: null, bienPadre: null,
  componentes: [], valorTotal: '1200000.00', finVida: '2031-02', mejoras: [], monedaCodigo: 'USD', valorMonedaOrigen: '1000.00', cotizacionOrigen: '1200.000000',
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  llamadas = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['bienes.ver', 'bienes.gestionar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.match(/\/monedas(\?|$)/)) return json([{ codigo: 'ARS', nombre: 'Peso', simbolo: '$' }, { codigo: 'USD', nombre: 'Dólar', simbolo: 'US$' }]);
    if (url.match(/\/rubros-bienes-uso|\/bienes-uso\/rubros/)) return json([{ id: 'r', nombre: 'Rodados', vidaUtilMeses: 60, activo: true }]);
    if (url.includes('/centros-costo')) return json([{ id: 'c1', codigo: 'ADM', nombre: 'Administración' }, { id: 'c2', codigo: 'VEN', nombre: 'Ventas' }]);
    if (url.includes('/bienes-uso/b1')) return json(BIEN);
    if (url.match(/\/bienes-uso(\?|$)/)) return json([
      { id: 'b3', numero: 9, descripcion: 'Acoplado', estado: 'ACTIVO', bienPadreId: null, bienPadre: null, rubro: 'Rodados', fechaAlta: '2026-03-15', monedaCodigo: 'USD', valorOrigen: '1.00', acumulada: '0.00', residual: '1.00', motivoBaja: null },
      { id: 'b2', numero: 8, descripcion: 'Motor', estado: 'ACTIVO', bienPadreId: 'b1', bienPadre: { id: 'b1', numero: 7, descripcion: 'Camión' }, rubro: 'Rodados', fechaAlta: '2026-03-15', valorOrigen: '1.00', acumulada: '0.00', residual: '1.00', motivoBaja: null },
    ]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const envolver = (n: React.ReactNode, ruta = '/') => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[ruta]}><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('bienes de uso en moneda extranjera (web, E86)', () => {
  it('la ficha muestra el valor en moneda de origen', async () => {
    envolver(<Routes><Route path="/contabilidad/bienes/:id" element={<FichaBienPage />} /></Routes>, '/contabilidad/bienes/b1');
    expect(await screen.findByText(/USD 1\.000,00 \(cotización 1\.200,00\)/)).toBeInTheDocument();
  });

  it('el listado muestra la moneda', async () => {
    envolver(<BienesPage />);
    expect(await screen.findByRole('columnheader', { name: 'Moneda' })).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'USD' })).toBeInTheDocument();
  });

  it('el alta manda la moneda, el importe y la cotización', async () => {
    envolver(<BienesPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Nuevo bien/ }));
    fireEvent.change(await screen.findByLabelText('Descripción'), { target: { value: 'Torno' } });
    fireEvent.change(screen.getByLabelText('Valor de origen'), { target: { value: '1200000' } });
    fireEvent.click(screen.getByRole('textbox', { name: 'Moneda extranjera' }));
    fireEvent.click(await screen.findByRole('option', { name: /USD/ }));
    fireEvent.change(screen.getByLabelText('Importe en moneda extranjera'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Cotización'), { target: { value: '1200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')).toBeTruthy());
    expect(llamadas.find((l) => l.metodo === 'POST')!.body).toMatchObject({ monedaCodigo: 'USD', valorMonedaOrigen: 1000, cotizacionOrigen: 1200 });
  });

  it('revisión: la edición de un bien manual corrige la cotización; la ficha la muestra con sus decimales', async () => {
    let guardado = false;
    envolver(<FormEdicionBien bien={{ id: 'b5', origen: 'MANUAL', descripcion: 'Torno', vidaUtilMeses: 24, valorResidual: '0.00', fechaAlta: '2026-03-15', valorOrigen: '1200000.00', monedaCodigo: 'USD', valorMonedaOrigen: '1000.00', cotizacionOrigen: '1200.000000' }} onGuardado={() => { guardado = true; }} />);
    fireEvent.change(await screen.findByLabelText('Cotización'), { target: { value: '1.200,5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(guardado).toBe(true));
    expect(llamadas.find((l) => l.metodo === 'PUT')!.body).toEqual({ monedaCodigo: 'USD', valorMonedaOrigen: 1000, cotizacionOrigen: 1200.5 });
  });

  it('revisión: la ficha muestra la cotización con hasta seis decimales', async () => {
    BIEN.cotizacionOrigen = '1234.567890';
    envolver(<Routes><Route path="/contabilidad/bienes/:id" element={<FichaBienPage />} /></Routes>, '/contabilidad/bienes/b1');
    expect(await screen.findByText(/cotización 1\.234,56789\)/)).toBeInTheDocument();
    BIEN.cotizacionOrigen = '1200.000000';
  });
});
