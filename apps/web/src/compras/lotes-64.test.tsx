import { describe, expect, it } from 'vitest';
import { muestraLotes } from './GrillaRenglones';

describe('muestraLotes (E64 §3)', () => {
  it('compra directa o desde una recepción que no movió stock', () => {
    expect(muestraLotes({ articuloId: 'a', origen: undefined })).toBe(true);
    expect(muestraLotes({ articuloId: 'a', origen: { origen: 'RECEPCION', informeRecepcionRenglonId: 'r' }, movioStock: false })).toBe(true);
    expect(muestraLotes({ articuloId: 'a', origen: { origen: 'RECEPCION', informeRecepcionRenglonId: 'r' }, movioStock: true })).toBe(false);
    expect(muestraLotes({ articuloId: 'a', origen: { origen: 'ORDEN_COMPRA', ordenCompraRenglonId: 'o' } })).toBe(false);
    expect(muestraLotes({ articuloId: null })).toBe(false);
  });
});

describe('alicuotaDeArticulo (E66)', () => {
  it('la nota de crédito desde una devolución toma la alícuota del artículo pedido por id; sin artículo, 21', async () => {
    const { alicuotaDeArticulo } = await import('./FacturaProveedorPage');
    const m = { x: { id: 'x', codigo: 'X', descripcion: 'X', alicuotaIva: '10.50', controlaStock: true, unidad: null, activo: true } };
    expect(alicuotaDeArticulo(m, 'x')).toBe('10.5');
    expect(alicuotaDeArticulo(m, 'otro')).toBe('21');
    expect(alicuotaDeArticulo(m, null)).toBe('21');
  });
});
