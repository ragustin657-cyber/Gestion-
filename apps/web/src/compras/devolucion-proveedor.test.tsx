import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { RUTAS_PAGINAS as RUTAS } from '../paginas/rutas';
import { avisosAltaComprobante, etiquetaSituacion, renglonDeDevolucionProveedor, TablaDevolucionesProveedor } from './devolucion-proveedor';

const envolver = (n: React.ReactNode) => render(<MantineProvider><QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider>{n}</AuthProvider></MemoryRouter></QueryClientProvider></MantineProvider>);

describe('devolución al proveedor (web, E60)', () => {
  it('traduce la situación de la devolución', () => {
    expect(['PENDIENTE', 'ACREDITADA', 'CERRADA', 'ANULADA'].map((s) => etiquetaSituacion(s as never))).toEqual(['Pendiente de NC', 'Acreditada', 'Cerrada', 'Anulada']);
  });

  it('arma el renglón de la nota de crédito con lo pendiente al costo de salida', () => {
    const r = renglonDeDevolucionProveedor({ remitoRenglonId: 'rr1', remitoId: 'd1', numero: 'R 0001-00000003', fecha: '2026-11-05', articuloId: 'a1', descripcion: 'Tornillos', cantidad: '5', pendiente: '3', costoUnitario: '100.5' }, '2', '21');
    expect(r).toEqual({
      articuloId: 'a1', descripcion: 'Tornillos', cantidad: '2', precioUnitario: '100.5', bonificacionPct: '0', alicuotaIva: '21',
      soloLectura: ['articuloId'], origen: { origen: 'DEVOLUCION', remitoRenglonId: 'rr1' }, etiqueta: 'Devolución R 0001-00000003',
      precioOrigen: { precio: '100.5', monedaCodigo: 'ARS', cotizacion: '1', convertido: '100.5', etiqueta: 'Devolución R 0001-00000003', sinCotizacionCero: true },
    });
  });

  it('revisión: en una nota de crédito en dólares el costo de salida se convierte con la cotización (sin cotización, sin precio)', () => {
    const p = { remitoRenglonId: 'rr1', remitoId: 'd1', numero: 'R 0001-00000003', fecha: '2026-11-05', articuloId: 'a1', descripcion: 'Tornillos', cantidad: '5', pendiente: '3', costoUnitario: '100000' };
    expect(renglonDeDevolucionProveedor(p, '3', '21', 'USD', '1000').precioUnitario).toBe('100');
    expect(renglonDeDevolucionProveedor(p, '3', '21', 'USD', '').precioUnitario).toBe('0');
    expect(renglonDeDevolucionProveedor(p, '3', '21', 'ARS', '').precioUnitario).toBe('100000');
  });

  it('revisión: el alta del comprobante avisa el stock insuficiente', () => {
    expect(avisosAltaComprobante({ numeroInterno: 7, advertencias: ['Stock insuficiente de ART-1 en Central: hay 1, se piden 2'] })).toEqual([
      { color: 'green', message: 'Comprobante cargado (N° interno 7)' },
      { color: 'orange', message: 'Stock insuficiente de ART-1 en Central: hay 1, se piden 2' },
    ]);
    expect(avisosAltaComprobante({ numeroInterno: 8 })).toEqual([{ color: 'green', message: 'Comprobante cargado (N° interno 8)' }]);
  });

  it('la consulta muestra situación y COT, y solo ofrece cerrar lo pendiente', () => {
    envolver(<TablaDevolucionesProveedor filas={[
      { id: 'd1', numeroTexto: 'R 0001-00000001', fecha: '2026-11-05', proveedor: 'Proveedor SA', situacion: 'PENDIENTE', estado: 'CONFIRMADO', cot: null, cotEstado: null, renglones: [] },
      { id: 'd2', numeroTexto: 'R 0001-00000002', fecha: '2026-11-05', proveedor: 'Proveedor SA', situacion: 'ACREDITADA', estado: 'CONFIRMADO', cot: '1234567890123456', cotEstado: 'OTORGADO', renglones: [] },
    ]} onCerrar={() => {}} onAnular={() => {}} onCambio={() => {}} />);
    expect(screen.getByText('Pendiente de NC')).toBeInTheDocument();
    expect(screen.getByText('Acreditada')).toBeInTheDocument();
    expect(screen.getByText('1234567890123456')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Cerrar pendiente' })).toHaveLength(1);
  });

  it('menú y rutas de alta y consulta', () => {
    const rutas = (m: NodoMenu[]): string[] => m.flatMap((n) => [n.ruta ?? '', ...rutas(n.hijos ?? [])]);
    expect(rutas(filtrarMenu(MENU, ['fc.crear']))).toContain('/compras/devolucion-proveedor');
    expect(rutas(filtrarMenu(MENU, ['fc.ver']))).toContain('/compras/devoluciones');
    expect(RUTAS.map((r) => r.ruta)).toEqual(expect.arrayContaining(['/compras/devolucion-proveedor', '/compras/devoluciones']));
  });
});
