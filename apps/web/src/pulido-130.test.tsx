import { adicionalesParaEnviar } from './ventas/ComisionesPages';

describe('pulido (130)', () => {
  it('una fila de vendedores adicionales con participación y sin vendedor no se descarta en silencio', () => {
    expect(() => adicionalesParaEnviar([{ vendedorId: null, participacion: 30 }])).toThrow('Elija el vendedor de cada fila de vendedores adicionales (o quite la fila)');
    expect(adicionalesParaEnviar([{ vendedorId: 'v1', participacion: '30' }, { vendedorId: null, participacion: '' }])).toEqual([{ vendedorId: 'v1', participacion: 30 }]);
  });

  it('E131: una fila sin vendedor y con participación 0 se ignora', () => {
    expect(adicionalesParaEnviar([{ vendedorId: null, participacion: 0 }, { vendedorId: null, participacion: '0' }, { vendedorId: null, participacion: '0.00' }])).toEqual([]);
  });
});

describe('pulido (132)', () => {
  it('la nota de crédito o débito avisa que toma el vendedor del comprobante asociado', async () => {
    const { avisoVendedorAsociado } = await import('./ventas/ComprobanteVentaPage');
    expect(avisoVendedorAsociado('NOTA_DEBITO', 'c1')).toBe('El vendedor y la comisión se toman del comprobante asociado');
    expect(avisoVendedorAsociado('NOTA_CREDITO', 'c1')).toBe('El vendedor y la comisión se toman del comprobante asociado');
    expect(avisoVendedorAsociado('NOTA_DEBITO', null)).toBeNull();
    expect(avisoVendedorAsociado('FACTURA', 'c1')).toBeNull();
  });
});

describe('pulido (133)', () => {
  it('una fila con vendedor y sin participación pide la participación (antes mandaba 0)', async () => {
    const { adicionalesParaEnviar } = await import('./ventas/ComisionesPages');
    expect(() => adicionalesParaEnviar([{ vendedorId: 'v1', participacion: '' }])).toThrow('Indique la participación de cada vendedor adicional');
  });

  it('la nota de crédito sin asociado no muestra la leyenda del vendedor', async () => {
    const { avisoVendedorAsociado } = await import('./ventas/ComprobanteVentaPage');
    expect(avisoVendedorAsociado('NOTA_CREDITO', null)).toBeNull();
  });
});
