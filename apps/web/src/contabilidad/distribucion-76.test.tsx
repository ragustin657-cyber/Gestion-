import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { DistribucionResultadosPage } from './DistribucionResultadosPage';

const PREVIA = {
  ejercicio: { id: 'e1', numero: 1 }, resultado: '300000', perdidasAcumuladas: '0', absorcionSugerida: '0', reservaLegalSugerida: '15000',
  capital: '1000000', reservaLegalActual: '0', cuentas: {}, avisos: [],
};
let posts: unknown[] = [];
beforeEach(() => {
  posts = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'a', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['plancuentas.ver', 'contabilidad.cerrar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, init?: RequestInit) => {
    const url = String(u);
    const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return json({ id: 'd1', numero: 1 }, 201); }
    if (url.includes('/previa')) return json(PREVIA);
    if (url.includes('/contabilidad/ejercicios')) return json([
      { id: 'e1', numero: 1, desde: '2026-01-01', hasta: '2026-12-31', estado: 'CERRADO', periodos: [] },
      { id: 'e2', numero: 2, desde: '2027-01-01', hasta: '2027-12-31', estado: 'ABIERTO', periodos: [] },
    ]);
    return json([]);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe('distribución de resultados (web, E76)', () => {
  it('E76: la previa precarga la reserva legal, muestra el remanente y registra los destinos', async () => {
    render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><DistribucionResultadosPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);
    fireEvent.change(await screen.findByLabelText('Fecha de la asamblea'), { target: { value: '2027-04-30' } });
    await waitFor(() => expect(screen.getByLabelText('Reserva legal')).toHaveValue('15000'));
    expect(screen.getByTestId('remanente')).toHaveTextContent('285.000,00');
    expect(screen.queryByLabelText('Confirmo una reserva legal menor que la de ley')).toBeNull();
    fireEvent.change(screen.getByLabelText('Dividendos en efectivo'), { target: { value: '100000' } });
    expect(screen.getByTestId('remanente')).toHaveTextContent('185.000,00');
    fireEvent.change(screen.getByLabelText('Reserva legal'), { target: { value: '10000' } });
    expect(screen.getByLabelText('Confirmo una reserva legal menor que la de ley')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar distribución' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reserva legal'), { target: { value: '15000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar distribución' }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      ejercicioId: 'e1', fecha: '2027-04-30', confirmarReservaMenor: false,
      destinos: [{ destino: 'RESERVA_LEGAL', importe: 15000 }, { destino: 'DIVIDENDO_EFECTIVO', importe: 100000 }],
    });
  });
});
