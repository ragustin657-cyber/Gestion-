import { lecturaCotizacion, reconvertir } from './formato';
import { renglonDeDevolucionProveedor } from './devolucion-proveedor';

describe('compras: menores de la E158 (E159)', () => {
  it('una cotización que no se puede leer lo avisa', () => {
    expect(lecturaCotizacion('1.125.5')).toBe('Cotización inválida: escríbala como 1250,50 o 1250.50');
    expect(lecturaCotizacion('abc')).toBe('Cotización inválida: escríbala como 1250,50 o 1250.50');
    expect(lecturaCotizacion('1.125')).toBe('Se toma 1.125,00');
    expect(lecturaCotizacion('')).toBeNull();
  });
  it('una devolución con precio editado no habla de «la orden»', () => {
    const p = { remitoRenglonId: 'rr1', remitoId: 'd1', numero: 'R 0001-00000003', fecha: '2026-11-05', articuloId: 'a1', descripcion: 'Tornillos', cantidad: '5', pendiente: '3', costoUnitario: '100000' };
    const r = { ...renglonDeDevolucionProveedor(p, '3', '21', 'USD', '1000'), precioUnitario: '95' };
    expect(reconvertir([r], { monedaCodigo: 'USD', cotizacion: '1250' })[0].etiqueta).toBe('Devolución R 0001-00000003 (precio editado)');
  });
});

describe('cotización ilegible: no se guarda (revisión E159)', () => {
  it('solo en moneda extranjera y con texto que no se puede leer', async () => {
    const { cotizacionIlegible } = await import('./formato');
    expect(cotizacionIlegible('USD', '1.125.5')).toBe(true);
    expect(cotizacionIlegible('USD', '1.250,50')).toBe(false);
    expect(cotizacionIlegible('USD', '')).toBe(false);
    expect(cotizacionIlegible('ARS', 'abc')).toBe(false);
  });
});
