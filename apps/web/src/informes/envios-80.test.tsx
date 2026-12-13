import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { EnviosProgramadosPage, frecuenciaTexto } from './EnviosProgramadosPage';

const ENVIO = { id: 'e1', nombre: 'Ventas del mes', informe: 'VENTAS', agrupar: 'cliente', moneda: 'ARS', periodo: 'MES_ANTERIOR', formato: 'xlsx', frecuencia: 'MENSUAL', dia: 1, destinatarios: ['a@b.com'], activo: true, proximoEnvio: '2027-01-01T00:00:00.000Z', ultimoEnvio: null, ultimoError: 'Configure el correo de la empresa' };
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
beforeEach(() => {
  llamadas = [];
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['informes.ver', 'informes.programar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200 });
    if (url.endsWith('/enviar')) return json({ enviado: true });
    if (url.includes('/informes/envios') && (o?.method ?? 'GET') === 'GET') return json([ENVIO]);
    return json(ENVIO);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const montar = () => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><EnviosProgramadosPage /></AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('envíos programados (web, E80)', () => {
  it('lista con frecuencia, próximo envío y último error', async () => {
    montar();
    expect(await screen.findByText('Ventas del mes')).toBeInTheDocument();
    expect(screen.getByText('Mensual, día 1')).toBeInTheDocument();
    expect(screen.getByText('01/01/2027')).toBeInTheDocument();
    expect(screen.getByText('Configure el correo de la empresa')).toBeInTheDocument();
    expect(frecuenciaTexto({ frecuencia: 'SEMANAL', dia: 1 })).toBe('Semanal, los lunes');
  });

  it('alta con destinatarios separados por coma y enviar ahora', async () => {
    montar();
    await screen.findByText('Ventas del mes');
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo envío' }));
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Deudores' } });
    fireEvent.change(screen.getByLabelText('Destinatarios'), { target: { value: 'x@y.com, z@y.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST' && l.url.endsWith('/informes/envios'))).toBe(true));
    const alta = llamadas.find((l) => l.metodo === 'POST' && l.url.endsWith('/informes/envios'))!;
    expect(alta.body).toMatchObject({ nombre: 'Deudores', destinatarios: ['x@y.com', 'z@y.com'], frecuencia: 'MENSUAL', dia: 1, informe: 'VENTAS' });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar ahora' }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === 'POST' && l.url.endsWith('/informes/envios/e1/enviar'))).toBe(true));
  });

  it('menú', () => {
    const todas = (ns: NodoMenu[]): string[] => ns.flatMap((n) => [n.titulo, ...todas(n.hijos ?? [])]);
    expect(todas(filtrarMenu(MENU, ['informes.ver', 'informes.programar']))).toContain('Envíos programados');
    expect(todas(filtrarMenu(MENU, ['informes.ver']))).not.toContain('Envíos programados');
  });
});
