import { adicionalesParaEnviar } from './ventas/ComisionesPages';

describe('pulido (130)', () => {
  it('una fila de vendedores adicionales con participación y sin vendedor no se descarta en silencio', () => {
    expect(() => adicionalesParaEnviar([{ vendedorId: null, participacion: 30 }])).toThrow('Elija el vendedor de cada fila de vendedores adicionales (o quite la fila)');
    expect(adicionalesParaEnviar([{ vendedorId: 'v1', participacion: '30' }, { vendedorId: null, participacion: '' }])).toEqual([{ vendedorId: 'v1', participacion: 30 }]);
  });

  it('E131: una fila sin vendedor y con participación 0 se ignora', () => {
    expect(adicionalesParaEnviar([{ vendedorId: null, participacion: 0 }, { vendedorId: null, participacion: '0' }])).toEqual([]);
  });
});
