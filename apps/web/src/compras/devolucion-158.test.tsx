import { renglonDeDevolucionProveedor } from './devolucion-proveedor';
import { lecturaCotizacion, reconvertir } from './formato';

const p = { remitoRenglonId: 'rr1', remitoId: 'd1', numero: 'R 0001-00000003', fecha: '2026-11-05', articuloId: 'a1', descripcion: 'Tornillos', cantidad: '5', pendiente: '3', costoUnitario: '100000' };

describe('devoluciones en la nota de crédito siguen a la moneda (E158)', () => {
  it('al cargar o cambiar la cotización, el precio de la devolución se recalcula', () => {
    const r = renglonDeDevolucionProveedor(p, '3', '21', 'USD', '');
    expect(r.precioUnitario).toBe('0');
    const [conCot] = reconvertir([r], { monedaCodigo: 'USD', cotizacion: '1000' });
    expect(conCot.precioUnitario).toBe('100');
    const [otraCot] = reconvertir([conCot], { monedaCodigo: 'USD', cotizacion: '1250' });
    expect(otraCot.precioUnitario).toBe('80');
    const [enPesos] = reconvertir([otraCot], { monedaCodigo: 'ARS', cotizacion: '' });
    expect([enPesos.precioUnitario, enPesos.etiqueta]).toEqual(['100000', 'Devolución R 0001-00000003']);
  });

  it('revisión: si después se borra la cotización, el precio vuelve a 0 (no al costo en pesos)', () => {
    const [conCot] = reconvertir([renglonDeDevolucionProveedor(p, '3', '21', 'USD', '1000')], { monedaCodigo: 'USD', cotizacion: '1000' });
    const [sinCot] = reconvertir([conCot], { monedaCodigo: 'USD', cotizacion: '' });
    expect([sinCot.precioUnitario, sinCot.etiqueta]).toEqual(['0', 'Devolución R 0001-00000003 (cargue la cotización)']);
    const [eur] = reconvertir([sinCot], { monedaCodigo: 'EUR', cotizacion: '' });
    expect(eur.precioUnitario).toBe('0');
    const [deNuevo] = reconvertir([eur], { monedaCodigo: 'EUR', cotizacion: '1250' });
    expect(deNuevo.precioUnitario).toBe('80');
  });

  it('un precio editado a mano no se pisa', () => {
    const r = { ...renglonDeDevolucionProveedor(p, '3', '21', 'USD', '1000'), precioUnitario: '95' };
    expect(reconvertir([r], { monedaCodigo: 'USD', cotizacion: '1250' })[0].precioUnitario).toBe('95');
  });
});

describe('cotización con punto de miles (E158)', () => {
  it('muestra el valor leído cuando el punto se toma como separador de miles', () => {
    expect(lecturaCotizacion('1.125')).toBe('Se toma 1.125,00');
    expect(lecturaCotizacion('1125')).toBeNull();
    expect(lecturaCotizacion('1,125')).toBeNull();
    expect(lecturaCotizacion('')).toBeNull();
  });
});
