import { describe, expect, it } from 'vitest';
import { vendedorPropuesto } from './ComprobanteVentaPage';
import { adicionalesParaEnviar } from './ComisionesPages';

describe('pulido (135)', () => {
  it('desde pedidos, el vendedor propuesto es el del pedido del primer renglón (como el servidor), no el del cliente', () => {
    const rs = [{ origen: 'DIRECTO' }, { pedidoRenglonId: 'b' }, { remitoRenglonId: 'r' }, { pedidoRenglonId: 'a' }];
    expect(vendedorPropuesto(rs, { a: 'V1', b: 'V2', r: 'V3' }, 'VC')).toBe('V2');
    expect(vendedorPropuesto(rs.slice(2), { a: 'V1', b: 'V2', r: 'V3' }, 'VC')).toBe('V3');
    expect(vendedorPropuesto([{ pedidoRenglonId: 'x' }], { x: null }, 'VC')).toBeNull();
    // un remito sin pedido no propone: sigue buscando
    expect(vendedorPropuesto([{ remitoRenglonId: 'sin' }, { pedidoRenglonId: 'a' }], { a: 'V1' }, 'VC')).toBe('V1');
    expect(vendedorPropuesto([{}], {}, 'VC')).toBe('VC');
    expect(vendedorPropuesto([], {}, null)).toBeNull();
  });

  it('una participación negativa o con texto dice que tiene que ser mayor que 0', () => {
    for (const participacion of [-5, '-5', 'abc'])
      expect(() => adicionalesParaEnviar([{ vendedorId: 'v1', participacion }])).toThrow('La participación de cada vendedor adicional tiene que ser mayor que 0');
    expect(() => adicionalesParaEnviar([{ vendedorId: 'v1', participacion: '' }])).toThrow('Indique la participación de cada vendedor adicional');
  });
});
