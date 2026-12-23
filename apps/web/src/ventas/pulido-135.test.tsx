import { describe, expect, it } from 'vitest';
import { renglonDePedido, renglonDeRemito, vendedoresDeOrigen, vendedorPropuesto } from './ComprobanteVentaPage';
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

  it('revisión: los pendientes elegidos guardan el vendedor por el mismo id que usa el renglón', () => {
    const pend = {
      remitos: [{ remitoRenglonId: 'rc', pedidoRenglonId: 'pX', vendedorPedido: 'V1', numero: 'R1', articuloId: null, descripcion: 'a', precioPedido: '10', alicuotaPedido: '21' }, { remitoRenglonId: 'rs', pedidoRenglonId: null, vendedorPedido: null, numero: 'R2', articuloId: null, descripcion: 'b', precioPedido: null, alicuotaPedido: null }],
      pedidos: [{ pedidoRenglonId: 'pa', vendedorPedido: 'V2', numero: 'Pedido 1', articuloId: null, descripcion: 'c', pendiente: '1', precioUnitario: '10', alicuota: '21', monedaPedido: 'ARS', cotizacionPedido: '1' }],
    };
    const origen = vendedoresDeOrigen(['rs', 'rc', 'pa'], pend);
    expect(origen).toEqual({ rc: 'V1', pa: 'V2' });
    // los renglones que arma la pantalla se encuentran por esos ids
    const renglones = [renglonDeRemito(pend.remitos[1], '1', '10', null), renglonDeRemito(pend.remitos[0], '1', '10', null), renglonDePedido(pend.pedidos[0], '1', 'ARS', '')];
    expect(vendedorPropuesto(renglones, origen, 'VC')).toBe('V1');
    expect(vendedorPropuesto(renglones.slice(2), origen, 'VC')).toBe('V2');
  });
});
