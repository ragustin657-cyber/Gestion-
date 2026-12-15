import { filtrarMenu, MENU, NodoMenu } from '../layout/menu';
import { cuerpoTercero } from '../paginas/TercerosPage';
import { consultaAgenda } from './CobranzasPages';
import { cuerpoEmision } from './ComprobanteVentaPage';

const rutas = (n: NodoMenu[]): string[] => n.flatMap((x) => [...(x.ruta ? [x.ruta] : []), ...rutas(x.hijos ?? [])]);

describe('cobradores y crédito (E112)', () => {
  it('cuerpo del tercero: vacíos como null', () => {
    expect(cuerpoTercero({ razonSocial: 'X', cobradorId: '', limiteCredito: '', diasMoraBloqueo: '', listaPreciosId: '', vendedorId: '' }))
      .toEqual({ razonSocial: 'X', cobradorId: null, limiteCredito: null, diasMoraBloqueo: null, listaPreciosId: null, vendedorId: null, tasaInteresMensual: null });
    expect(cuerpoTercero({ cobradorId: 'c1', limiteCredito: 5000, diasMoraBloqueo: 0 })).toMatchObject({ cobradorId: 'c1', limiteCredito: 5000, diasMoraBloqueo: 0 });
  });

  it('consulta de la agenda con cobrador', () => {
    expect(consultaAgenda({ filtros: [], minDias: '', busqueda: '', cobradorId: 'ninguno' })).toEqual({ soloHoy: undefined, incumplidas: undefined, minDias: undefined, q: undefined, cobradorId: 'ninguno' });
    expect(consultaAgenda({ filtros: ['hoy'], minDias: 10, busqueda: 'a', cobradorId: null })).toEqual({ soloHoy: 'true', incumplidas: undefined, minDias: 10, q: 'a', cobradorId: undefined });
  });

  it('cuerpo de la emisión', () => {
    expect(cuerpoEmision(false)).toBeUndefined();
    expect(cuerpoEmision(true)).toEqual({ excederCredito: true });
  });

  it('menú de cobradores con venta.maestros', () => {
    expect(rutas(filtrarMenu(MENU, ['venta.maestros']))).toContain('/maestros/cobradores');
    expect(rutas(filtrarMenu(MENU, []))).not.toContain('/maestros/cobradores');
  });
});

describe('casilla exceder crédito (revisión E112)', () => {
  it('se destilda al cambiar cliente o tipo y no aplica a notas de crédito', async () => {
    const { renderHook, act } = await import('@testing-library/react');
    const { useExcederCredito } = await import('./ComprobanteVentaPage');
    const h = renderHook(({ t, tipo }) => useExcederCredito(t, tipo), { initialProps: { t: 'c1', tipo: 'FACTURA' } });
    act(() => h.result.current[1](true));
    expect(h.result.current[0]).toBe(true);
    h.rerender({ t: 'c2', tipo: 'FACTURA' });
    expect(h.result.current[0]).toBe(false);
    act(() => h.result.current[1](true));
    h.rerender({ t: 'c2', tipo: 'NOTA_DEBITO' });
    expect(h.result.current[0]).toBe(false);
    act(() => h.result.current[1](true));
    h.rerender({ t: 'c2', tipo: 'NOTA_CREDITO' });
    expect(h.result.current[0]).toBe(false);
  });
});
