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
