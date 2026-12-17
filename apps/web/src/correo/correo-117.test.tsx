import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { EnviosProgramadosPage } from '../informes/EnviosProgramadosPage';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { ComprobantesVentaPage } from '../ventas/ConsultasVentasPages';
import { FormConfigCorreo } from './ConfigCorreoPage';
import { CorreosEnviadosPage } from './CorreosEnviadosPage';
import { BotonEnviarMail } from './EnviarMail';

const inicial = {
  servidor: null, puerto: 587, seguro: false, usuario: null, remitenteNombre: null, remitenteEmail: null, asunto: 'A', cuerpo: 'B', claveCargada: false,
  asuntoComprobante: '{comprobante} - {empresa}', cuerpoComprobante: 'C', asuntoRecibo: '{recibo} - {empresa}', cuerpoRecibo: 'R', confirmacionLectura: false, pausaMasivoSeg: 0,
};
let llamadas: { url: string; metodo: string; body: unknown }[] = [];
let respuestas: Record<string, unknown> = {};
beforeEach(() => {
  llamadas = [];
  respuestas = {};
  localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['venta.ver', 'venta.emitir', 'cobro.registrar', 'correo.configurar', 'informes.ver', 'informes.programar', 'cobranzas.gestionar'] }));
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    const url = String(u);
    llamadas.push({ url, metodo: o?.method ?? 'GET', body: o?.body ? JSON.parse(String(o.body)) : null });
    const clave = Object.keys(respuestas).find((k) => url.includes(k));
    return new Response(JSON.stringify(clave ? respuestas[clave] : {}), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const montar = (n: ReactNode) => render(<MantineProvider><Notifications /><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('correo (web, E117)', () => {
  it('configuración: proveedor, plantillas de comprobante y recibo, confirmación de lectura y pausa', () => {
    const guardados: Record<string, unknown>[] = [];
    montar(<FormConfigCorreo inicial={inicial} onGuardar={(d) => guardados.push(d)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Gmail' }));
    expect((screen.getByLabelText('Servidor SMTP') as HTMLInputElement).value).toBe('smtp.gmail.com');
    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'yo@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Clave'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Nombre del remitente'), { target: { value: 'Ventas' } });
    fireEvent.change(screen.getByLabelText('Email del remitente'), { target: { value: 'yo@gmail.com' } });
    fireEvent.change(screen.getByLabelText('Asunto de comprobantes'), { target: { value: 'Su {comprobante}' } });
    fireEvent.change(screen.getByLabelText('Texto de recibos'), { target: { value: 'Gracias {cliente}' } });
    fireEvent.click(screen.getByLabelText('Pedir confirmación de lectura'));
    fireEvent.change(screen.getByLabelText('Pausa entre mails masivos (segundos)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(guardados[0]).toMatchObject({ servidor: 'smtp.gmail.com', puerto: 587, seguro: false, asuntoComprobante: 'Su {comprobante}', cuerpoRecibo: 'Gracias {cliente}', confirmacionLectura: true, pausaMasivoSeg: 2 });
  });

  it('enviar por mail: destinatario opcional y aviso del envío', async () => {
    respuestas = { '/mail': { destinatario: 'otro@cliente.com' } };
    montar(<BotonEnviarMail ruta="/ventas/recibos/r1/mail" email="compras@norte.com" />);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar por mail' }));
    const d = await screen.findByLabelText('Destinatario');
    expect((d as HTMLInputElement).placeholder).toBe('compras@norte.com');
    fireEvent.change(d, { target: { value: 'otro@cliente.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')).toMatchObject({ url: '/api/ventas/recibos/r1/mail', body: { destinatario: 'otro@cliente.com' } }));
    expect(await screen.findByText('Mail enviado a otro@cliente.com')).toBeInTheDocument();
  });

  it('correos enviados: estado, error y lectura', async () => {
    respuestas = { '/correo/enviados': { items: [
      { id: '1', tipo: 'COMPROBANTE', destinatario: 'a@b.com', asunto: 'Factura A', estado: 'ENVIADO', error: null, leidoEn: '2026-12-10T12:00:00.000Z', enviadoEn: '2026-12-10T10:00:00.000Z' },
      { id: '2', tipo: 'RECIBO', destinatario: 'c@d.com', asunto: 'Recibo', estado: 'ERROR', error: '550 buzón inexistente', leidoEn: null, enviadoEn: '2026-12-10T11:00:00.000Z' },
    ], total: 2 } };
    montar(<CorreosEnviadosPage />);
    expect(await screen.findByText('Factura A')).toBeInTheDocument();
    expect(screen.getByText('550 buzón inexistente')).toBeInTheDocument();
    expect(screen.getByText(/Leído 10\/12\/2026/)).toBeInTheDocument();
  });

  it('mail masivo de comprobantes', async () => {
    respuestas = {
      '/mail-masivo': { enviados: [{ id: 'c1', comprobante: 'Factura A 0001-00000001', destinatario: 'a@b.com' }], omitidos: [{ id: 'c2', motivo: 'El cliente no tiene email' }] },
      '/ventas/comprobantes': { items: [
        { id: 'c1', tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 1, fecha: '2026-12-01', estado: 'AUTORIZADO', total: '100', monedaCodigo: 'ARS', tercero: { razonSocial: 'Norte' } },
        { id: 'c2', tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 2, fecha: '2026-12-01', estado: 'AUTORIZADO', total: '100', monedaCodigo: 'ARS', tercero: { razonSocial: 'Sur' } },
      ], total: 2 },
    };
    montar(<ComprobantesVentaPage />);
    fireEvent.click(await screen.findByLabelText('Seleccionar Factura A 0001-00000001'));
    fireEvent.click(screen.getByLabelText('Seleccionar Factura A 0001-00000002'));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar por mail (2)' }));
    await waitFor(() => expect(llamadas.find((l) => l.url.endsWith('/mail-masivo'))?.body).toEqual({ ids: ['c1', 'c2'] }));
    expect(await screen.findByText('1 enviado, 1 omitido')).toBeInTheDocument();
    expect(screen.getByText(/El cliente no tiene email/)).toBeInTheDocument();
  });

  it('envío programado de resúmenes de cuenta: sin moneda, período ni formato', async () => {
    respuestas = { '/informes/envios': [] };
    montar(<EnviosProgramadosPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo envío' }));
    const modal = await screen.findByRole('dialog');
    fireEvent.click(within(modal).getByDisplayValue('Ventas'));
    fireEvent.click(await screen.findByRole('option', { name: 'Resúmenes de cuenta a clientes' }));
    expect(within(modal).queryByDisplayValue('Pesos')).toBeNull();
    expect(within(modal).getByText(/cada cliente con saldo vencido y email/)).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText('Nombre'), { target: { value: 'Resúmenes' } });
    fireEvent.change(within(modal).getByLabelText('Destinatarios'), { target: { value: 'cobranzas@demo.com' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === 'POST')?.body).toMatchObject({ informe: 'RESUMENES_CUENTA', agrupar: null, destinatarios: ['cobranzas@demo.com'] }));
  });

  it('menú', () => {
    const titulos = (m: NodoMenu[]): string[] => m.flatMap((n) => [n.titulo, ...titulos(n.hijos ?? [])]);
    expect(titulos(filtrarMenu(MENU, ['venta.ver']))).toContain('Correos enviados');
  });

  it('revisión: sin emitir no hay mail masivo; resúmenes "enviar ahora" en segundo plano', async () => {
    localStorage.setItem('gestion.sesion', JSON.stringify({ token: 't', usuario: { id: 'u', nombre: 'U' }, empresa: { id: 'e', razonSocial: 'SA', condicionIva: 'RESPONSABLE_INSCRIPTO' }, permisos: ['venta.ver', 'informes.ver', 'informes.programar'] }));
    respuestas = { '/ventas/comprobantes': { items: [{ id: 'c1', tipo: 'FACTURA', letra: 'A', puntoVenta: 1, numero: 1, fecha: '2026-12-01', estado: 'AUTORIZADO', total: '100', monedaCodigo: 'ARS', tercero: { razonSocial: 'Norte' } }], total: 1 } };
    const { unmount } = montar(<ComprobantesVentaPage />);
    expect(await screen.findByText('Norte')).toBeInTheDocument();
    expect(screen.queryByLabelText('Seleccionar Factura A 0001-00000001')).toBeNull();
    unmount();
    respuestas = { '/enviar': { enviado: false, enCurso: true }, '/informes/envios': [{ id: 'e1', nombre: 'Resúmenes', informe: 'RESUMENES_CUENTA', agrupar: null, moneda: 'ARS', periodo: 'MES_ANTERIOR', formato: 'xlsx', frecuencia: 'SEMANAL', dia: 1, destinatarios: ['a@b.com'], activo: true, proximoEnvio: '2027-01-04T00:00:00.000Z', ultimoEnvio: null, ultimoError: null }] };
    montar(<EnviosProgramadosPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar ahora' }));
    expect(await screen.findByText('Envío en curso: los destinatarios reciben el aviso al terminar')).toBeInTheDocument();
  });
});
